package monitor

import (
	"context"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"os"
	"sync/atomic"
	"testing"
	"time"

	"uptime-up/backend/internal/database"
)

func TestURLAndAddresses(t *testing.T) {
	for _, raw := range []string{"http://example.com", "https://example.com/path?q=1"} {
		if !validURL(raw) {
			t.Errorf("rejected %q", raw)
		}
	}
	for _, raw := range []string{"file:///etc/passwd", "http://user:password@example.com", "http://example.com/#fragment", "https://"} {
		if validURL(raw) {
			t.Errorf("accepted %q", raw)
		}
	}
	for _, ip := range []string{"127.0.0.1", "10.0.0.1", "169.254.169.254", "::1", "::ffff:192.168.1.1", "100.64.0.1"} {
		if publicIP(netip.MustParseAddr(ip)) {
			t.Errorf("accepted %s", ip)
		}
	}
	if !publicIP(netip.MustParseAddr("8.8.8.8")) {
		t.Error("rejected public address")
	}
}

func TestPollingIntegration(t *testing.T) {
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("TEST_DATABASE_URL is not set")
	}
	db, err := database.Open(dsn)
	if err != nil {
		t.Fatal(err)
	}
	sqlDB, err := db.DB()
	if err != nil {
		t.Fatal(err)
	}
	defer sqlDB.Close()
	var userID int64
	if err = db.Raw("INSERT INTO users (login, password_hash) VALUES (?, ?) RETURNING id", "monitor-test-"+time.Now().Format("150405.000000000"), "unused").Scan(&userID).Error; err != nil {
		t.Fatal(err)
	}
	defer db.Exec("DELETE FROM users WHERE id = ?", userID)
	var hits atomic.Int32
	site := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { hits.Add(1); w.WriteHeader(http.StatusNoContent) }))
	defer site.Close()
	s := New(db)
	s.client = site.Client()
	m := Monitor{UserID: userID, URL: site.URL, IntervalSeconds: 60, NextCheckAt: time.Now().Add(-time.Second)}
	if err = db.Create(&m).Error; err != nil {
		t.Fatal(err)
	}
	if err = db.Model(&m).Update("lease_until", time.Now().Add(time.Minute)).Error; err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	go s.Run(ctx)
	time.Sleep(1200 * time.Millisecond)
	if hits.Load() != 0 {
		t.Fatal("active lease was ignored")
	}
	if err = db.Model(&m).Update("lease_until", time.Now().Add(-time.Second)).Error; err != nil {
		t.Fatal(err)
	}
	deadline := time.Now().Add(5 * time.Second)
	for time.Now().Before(deadline) {
		if err = db.First(&m, m.ID).Error; err != nil {
			t.Fatal(err)
		}
		if m.CheckedAt != nil {
			break
		}
		time.Sleep(50 * time.Millisecond)
	}
	if m.CheckedAt == nil || m.IsUp == nil || !*m.IsUp || m.StatusCode == nil || *m.StatusCode != 204 || hits.Load() != 1 {
		t.Fatalf("unexpected result: %+v, hits=%d", m, hits.Load())
	}
	if time.Until(m.NextCheckAt) < 50*time.Second {
		t.Fatalf("next check not scheduled: %v", m.NextCheckAt)
	}
}

func TestRedirectIsNotFollowed(t *testing.T) {
	var destinationHits atomic.Int32
	site := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/destination" {
			destinationHits.Add(1)
			http.Error(w, "down", 500)
			return
		}
		http.Redirect(w, r, "/destination", http.StatusFound)
	}))
	defer site.Close()
	s := New(nil)
	s.client.Transport = site.Client().Transport
	response, err := s.client.Get(site.URL)
	if err != nil {
		t.Fatal(err)
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusFound || destinationHits.Load() != 0 {
		t.Fatalf("status %d, destination requests %d", response.StatusCode, destinationHits.Load())
	}
}
