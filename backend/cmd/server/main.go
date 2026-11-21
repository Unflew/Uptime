package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"time"

	"uptime-up/backend/internal/auth"
	"uptime-up/backend/internal/config"
	"uptime-up/backend/internal/database"
	"uptime-up/backend/internal/monitor"
)

func main() {
	cfg, err := config.Load()
	if err != nil {
		log.Fatal(err)
	}
	db, err := database.Open(cfg.DatabaseURL)
	if err != nil {
		log.Fatal("database connection failed")
	}
	sqlDB, err := db.DB()
	if err != nil {
		log.Fatal("database initialization failed")
	}
	defer sqlDB.Close()
	service := auth.New(db, cfg.JWTSecret, cfg.AccessTTL, cfg.RefreshTTL)
	monitors := monitor.New(db)
	go monitors.Run(context.Background())
	mux := http.NewServeMux()
	mux.Handle("/monitors", service.RequireAuth(monitors.Handler()))
	mux.Handle("/", service.Handler())
	server := &http.Server{Addr: cfg.Addr, Handler: mux, ReadHeaderTimeout: 5 * time.Second}
	log.Printf("server listening on %s", cfg.Addr)
	if err := server.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		log.Fatal(err)
	}
}
