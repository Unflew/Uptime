package monitor

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"

	"gorm.io/gorm"
	"uptime-up/backend/internal/auth"
)

type Monitor struct {
	ID              int64      `json:"id"`
	UserID          int64      `json:"-"`
	URL             string     `json:"url"`
	IntervalSeconds int        `json:"interval_seconds"`
	NextCheckAt     time.Time  `json:"-"`
	LeaseVersion    int64      `json:"-"`
	CheckedAt       *time.Time `json:"checked_at"`
	StatusCode      *int       `json:"status_code"`
	IsUp            *bool      `json:"is_up"`
	ResponseMs      *int64     `json:"response_ms"`
}

type Service struct {
	db     *gorm.DB
	client *http.Client
}

func New(db *gorm.DB) *Service {
	transport := &http.Transport{Proxy: nil, DialContext: safeDial, DisableKeepAlives: true}
	return &Service{db: db, client: &http.Client{Transport: transport, Timeout: 10 * time.Second, CheckRedirect: func(_ *http.Request, _ []*http.Request) error { return http.ErrUseLastResponse }}}
}

func safeDial(ctx context.Context, network, address string) (net.Conn, error) {
	host, port, err := net.SplitHostPort(address)
	if err != nil {
		return nil, err
	}
	ips, err := net.DefaultResolver.LookupNetIP(ctx, "ip", host)
	if err != nil {
		return nil, err
	}
	for _, ip := range ips {
		if !publicIP(ip) {
			return nil, errors.New("non-public address")
		}
	}
	var last error
	for _, ip := range ips {
		var conn net.Conn
		conn, last = (&net.Dialer{}).DialContext(ctx, network, net.JoinHostPort(ip.String(), port))
		if last == nil {
			return conn, nil
		}
	}
	if last == nil {
		last = errors.New("no addresses")
	}
	return nil, last
}
func publicIP(ip netip.Addr) bool {
	ip = ip.Unmap()
	if !ip.IsGlobalUnicast() || ip.IsPrivate() || ip.IsLoopback() || ip.IsLinkLocalUnicast() {
		return false
	}
	for _, cidr := range []string{"0.0.0.0/8", "100.64.0.0/10", "192.0.0.0/24", "192.0.2.0/24", "198.18.0.0/15", "198.51.100.0/24", "203.0.113.0/24", "240.0.0.0/4", "2001:db8::/32", "2001::/23", "64:ff9b::/96", "64:ff9b:1::/48", "2002::/16"} {
		if netip.MustParsePrefix(cidr).Contains(ip) {
			return false
		}
	}
	return true
}
func validURL(raw string) bool {
	u, err := url.Parse(raw)
	return err == nil && len(raw) <= 2048 && (u.Scheme == "http" || u.Scheme == "https") && u.Hostname() != "" && u.User == nil && u.Fragment == "" && !strings.ContainsAny(raw, "\r\n\t")
}
func reply(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}
func (s *Service) Handler() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		id, _ := auth.UserIDFromContext(r.Context())
		switch r.Method {
		case http.MethodGet:
			var monitors []Monitor
			if err := s.db.WithContext(r.Context()).Where("user_id = ?", id).Order("id DESC").Find(&monitors).Error; err != nil {
				reply(w, 500, map[string]string{"error": "database error"})
				return
			}
			reply(w, 200, monitors)
		case http.MethodPost:
			var req struct {
				URL             string `json:"url"`
				IntervalSeconds int    `json:"interval_seconds"`
			}
			dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096))
			dec.DisallowUnknownFields()
			if dec.Decode(&req) != nil || dec.Decode(&struct{}{}) != io.EOF || !validURL(req.URL) || req.IntervalSeconds < 60 || req.IntervalSeconds > 86400 {
				reply(w, 400, map[string]string{"error": "invalid monitor"})
				return
			}
			m := Monitor{UserID: id, URL: req.URL, IntervalSeconds: req.IntervalSeconds, NextCheckAt: time.Now().UTC()}
			if err := s.db.WithContext(r.Context()).Create(&m).Error; err != nil {
				reply(w, 500, map[string]string{"error": "database error"})
				return
			}
			reply(w, 201, m)
		case http.MethodDelete:
			monitorID, err := strconv.ParseInt(r.URL.Query().Get("id"), 10, 64)
			if err != nil || monitorID <= 0 {
				reply(w, 400, map[string]string{"error": "invalid id"})
				return
			}
			result := s.db.WithContext(r.Context()).Where("id = ? AND user_id = ?", monitorID, id).Delete(&Monitor{})
			if result.Error != nil {
				reply(w, 500, map[string]string{"error": "database error"})
				return
			}
			if result.RowsAffected == 0 {
				reply(w, 404, map[string]string{"error": "not found"})
				return
			}
			reply(w, 200, map[string]bool{"deleted": true})
		default:
			w.Header().Set("Allow", "GET, POST, DELETE")
			reply(w, 405, map[string]string{"error": "method not allowed"})
		}
	})
}

// Run claims due checks in the database so multiple server instances do not duplicate them.
func (s *Service) Run(ctx context.Context) {
	ticker := time.NewTicker(time.Second)
	defer ticker.Stop()
	slots := make(chan struct{}, 20)
	var workers sync.WaitGroup
	defer workers.Wait()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
		for {
			select {
			case slots <- struct{}{}:
			default:
				goto nextTick
			}
			var m Monitor
			result := s.db.WithContext(ctx).Raw(`UPDATE monitors SET lease_until = NOW() + interval '30 seconds', lease_version = lease_version + 1 WHERE id = (SELECT id FROM monitors WHERE next_check_at <= NOW() AND (lease_until IS NULL OR lease_until <= NOW()) ORDER BY next_check_at FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING *`).Scan(&m)
			if result.Error != nil {
				log.Printf("monitor claim: %v", result.Error)
			}
			if result.Error != nil || result.RowsAffected == 0 {
				<-slots
				break
			}
			workers.Add(1)
			go func() { defer workers.Done(); defer func() { <-slots }(); s.check(ctx, m) }()
		}
	nextTick:
	}
}
func (s *Service) check(ctx context.Context, m Monitor) {
	start := time.Now()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, m.URL, nil)
	var code *int
	up := false
	if err == nil {
		var response *http.Response
		response, err = s.client.Do(req)
		if err == nil {
			c := response.StatusCode
			code = &c
			up = c >= 200 && c < 400
			response.Body.Close()
		}
	}
	elapsed := time.Since(start).Milliseconds()
	now := time.Now().UTC()
	if err := s.db.WithContext(ctx).Model(&Monitor{}).Where("id = ? AND lease_version = ?", m.ID, m.LeaseVersion).Updates(map[string]any{"checked_at": now, "status_code": code, "is_up": up, "response_ms": elapsed, "lease_until": nil, "next_check_at": now.Add(time.Duration(m.IntervalSeconds) * time.Second)}).Error; err != nil {
		log.Printf("monitor %d result: %v", m.ID, err)
	}
}
