package main

import (
	"bufio"
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"golang.org/x/crypto/ssh"
)

const testAccessKey = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"

type mockRelay struct {
	listener    net.Listener
	fingerprint string
	mu          sync.Mutex
	connections []*ssh.ServerConn
	keys        []string
	current     *ssh.ServerConn
}

func newRelay(t *testing.T) *mockRelay {
	t.Helper()
	_, key, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	signer, err := ssh.NewSignerFromKey(key)
	if err != nil {
		t.Fatal(err)
	}
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	relay := &mockRelay{listener: ln, fingerprint: ssh.FingerprintSHA256(signer.PublicKey())}
	cfg := &ssh.ServerConfig{PasswordCallback: func(meta ssh.ConnMetadata, password []byte) (*ssh.Permissions, error) {
		if meta.User() != "arcade-test" || string(password) != testAccessKey {
			return nil, fmt.Errorf("denied")
		}
		return nil, nil
	}}
	cfg.AddHostKey(signer)
	go func() {
		for {
			raw, e := ln.Accept()
			if e != nil {
				return
			}
			go func() {
				conn, channels, requests, e := ssh.NewServerConn(raw, cfg)
				if e != nil {
					raw.Close()
					return
				}
				relay.mu.Lock()
				relay.connections = append(relay.connections, conn)
				relay.mu.Unlock()
				go func() {
					for channel := range channels {
						_ = channel.Reject(ssh.Prohibited, "not allowed")
					}
				}()
				for request := range requests {
					if request.Type == "tunnel-open@ontech.dev" {
						var v map[string]string
						if json.Unmarshal(request.Payload, &v) != nil || !keyPattern.MatchString(v["key"]) || v["protocol"] != "http" {
							_ = request.Reply(false, []byte(`{"error":"invalid"}`))
							continue
						}
						relay.mu.Lock()
						relay.keys = append(relay.keys, v["key"])
						relay.current = conn
						relay.mu.Unlock()
						body, _ := json.Marshal(map[string]any{"id": "test-tunnel", "name": "arcade-test", "address": "fixedgames.example.test", "host": "fixedgames.example.test", "port": 0, "protocol": "http", "url": "https://fixedgames.example.test"})
						_ = request.Reply(true, body)
					} else {
						_ = request.Reply(request.Type == "keepalive@openssh.com", nil)
					}
				}
			}()
		}
	}()
	t.Cleanup(func() {
		ln.Close()
		relay.mu.Lock()
		defer relay.mu.Unlock()
		for _, c := range relay.connections {
			_ = c.Close()
		}
	})
	return relay
}
func (r *mockRelay) forward(t *testing.T) string {
	t.Helper()
	r.mu.Lock()
	conn := r.current
	r.mu.Unlock()
	if conn == nil {
		t.Fatal("no tunnel")
	}
	meta, _ := json.Marshal(map[string]string{"tunnelId": "test-tunnel", "origin": "192.0.2.44:4444"})
	channel, requests, err := conn.OpenChannel("tunnel-connection@ontech.dev", meta)
	if err != nil {
		t.Fatal(err)
	}
	defer channel.Close()
	go ssh.DiscardRequests(requests)
	_, err = io.WriteString(channel, "GET /probe HTTP/1.1\r\nHost: fixedgames.example.test\r\nConnection: close\r\n\r\n")
	if err != nil {
		t.Fatal(err)
	}
	_ = channel.CloseWrite()
	reply, err := http.ReadResponse(bufio.NewReader(channel), nil)
	if err != nil {
		t.Fatal(err)
	}
	defer reply.Body.Close()
	body, err := io.ReadAll(reply.Body)
	if err != nil {
		t.Fatal(err)
	}
	return string(body)
}
func backend(t *testing.T) (int, string) {
	t.Helper()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { fmt.Fprint(w, "arcade:"+r.URL.Path+":"+r.Host) }))
	t.Cleanup(server.Close)
	_, port, _ := net.SplitHostPort(strings.TrimPrefix(server.URL, "http://"))
	p, _ := strconv.Atoi(port)
	return p, server.URL
}
func makeConfig(t *testing.T, r *mockRelay, port int) config {
	return config{Version: 1, Server: r.listener.Addr().String(), User: "arcade-test", AccessKey: testAccessKey, Fingerprint: r.fingerprint, KeyDirectory: filepath.Join(t.TempDir(), "identities"), Services: []service{{ID: "games", Port: port}}}
}
func eventsPipe(t *testing.T) (*output, <-chan event, func()) {
	t.Helper()
	r, w := io.Pipe()
	events := make(chan event, 100)
	go func() {
		defer close(events)
		scan := bufio.NewScanner(r)
		for scan.Scan() {
			var e event
			if json.Unmarshal(scan.Bytes(), &e) == nil {
				events <- e
			}
		}
	}()
	return &output{enc: json.NewEncoder(w)}, events, func() { w.Close(); r.Close() }
}
func awaitEvent(t *testing.T, events <-chan event, state string) event {
	t.Helper()
	timer := time.NewTimer(12 * time.Second)
	defer timer.Stop()
	for {
		select {
		case e, ok := <-events:
			if !ok {
				t.Fatal("events ended")
			}
			if e.State == state {
				return e
			}
		case <-timer.C:
			t.Fatal("event timeout: " + state)
		}
	}
}
func launchWorker(t *testing.T, c config) (<-chan event, func()) {
	t.Helper()
	ctx, cancel := context.WithCancel(context.Background())
	out, events, closePipe := eventsPipe(t)
	done := make(chan struct{})
	go func() { defer close(done); publish(ctx, c, c.Services[0], out) }()
	stop := func() {
		cancel()
		select {
		case <-done:
		case <-time.After(5 * time.Second):
			t.Error("worker did not stop")
		}
		closePipe()
	}
	return events, stop
}
func TestValidation(t *testing.T) {
	relay := newRelay(t)
	port, _ := backend(t)
	c := makeConfig(t, relay, port)
	if validate(c) != nil {
		t.Fatal("valid config rejected")
	}
	for _, change := range []func(*config){func(v *config) { v.AccessKey = "bad" }, func(v *config) { v.Fingerprint = "SHA256:bad" }, func(v *config) { v.Server = "https://relay:443" }, func(v *config) { v.Services = []service{{ID: "admin", Port: 18189}} }, func(v *config) { v.Services = []service{{ID: "games", Port: 18188}, {ID: "account", Port: 18188}} }, func(v *config) { v.KeyDirectory = "relative" }} {
		v := c
		change(&v)
		if validate(v) == nil {
			t.Fatal("invalid config accepted")
		}
	}
}
func TestForwardAndStableIdentityAcrossTargetPort(t *testing.T) {
	relay := newRelay(t)
	port, _ := backend(t)
	c := makeConfig(t, relay, port)
	events, stop := launchWorker(t, c)
	first := awaitEvent(t, events, "connected")
	if got := relay.forward(t); got != "arcade:/probe:fixedgames.example.test" {
		t.Fatalf("unexpected response %q", got)
	}
	stop()
	port2, _ := backend(t)
	c.Services[0].Port = port2
	events, stop = launchWorker(t, c)
	second := awaitEvent(t, events, "connected")
	if first.URL != second.URL {
		t.Fatal("URL changed")
	}
	_ = relay.forward(t)
	stop()
	relay.mu.Lock()
	defer relay.mu.Unlock()
	if len(relay.keys) != 2 || relay.keys[0] != relay.keys[1] {
		t.Fatal("identity changed after reconnect or target port change")
	}
}
func TestPinnedHostMismatchAndAuthFailure(t *testing.T) {
	relay := newRelay(t)
	port, _ := backend(t)
	c := makeConfig(t, relay, port)
	c.Fingerprint = "SHA256:" + strings.Repeat("A", 43)
	events, stop := launchWorker(t, c)
	e := awaitEvent(t, events, "error")
	if e.Code != "HOST_KEY_MISMATCH" {
		t.Fatalf("wrong error: %s", e.Code)
	}
	stop()
	c.Fingerprint = relay.fingerprint
	c.AccessKey = strings.Repeat("b", 64)
	events, stop = launchWorker(t, c)
	e = awaitEvent(t, events, "error")
	if e.Code != "AUTH_FAILED" {
		t.Fatalf("wrong error: %s", e.Code)
	}
	stop()
}
func TestCorruptIdentityPreserved(t *testing.T) {
	relay := newRelay(t)
	port, _ := backend(t)
	c := makeConfig(t, relay, port)
	events, stop := launchWorker(t, c)
	awaitEvent(t, events, "connected")
	stop()
	files, err := filepath.Glob(filepath.Join(c.KeyDirectory, "*.key"))
	if err != nil || len(files) != 1 {
		t.Fatal("identity missing")
	}
	if err = os.WriteFile(files[0], []byte("corrupt-identity"), 0600); err != nil {
		t.Fatal(err)
	}
	events, stop = launchWorker(t, c)
	e := awaitEvent(t, events, "error")
	if e.Code != "IDENTITY_ERROR" {
		t.Fatalf("wrong error: %s", e.Code)
	}
	stop()
	data, _ := os.ReadFile(files[0])
	if string(data) != "corrupt-identity" {
		t.Fatal("corrupt identity was overwritten")
	}
}
func TestParentPipeEOFStopsTunnel(t *testing.T) {
	relay := newRelay(t)
	port, _ := backend(t)
	c := makeConfig(t, relay, port)
	inputR, inputW := io.Pipe()
	outputR, outputW := io.Pipe()
	done := make(chan int, 1)
	events := make(chan event, 100)
	go func() {
		scan := bufio.NewScanner(outputR)
		for scan.Scan() {
			var e event
			if json.Unmarshal(scan.Bytes(), &e) == nil {
				events <- e
			}
		}
	}()
	go func() { done <- run(inputR, outputW); outputW.Close() }()
	encoded, _ := json.Marshal(c)
	_, _ = inputW.Write(append(encoded, '\n'))
	awaitEvent(t, events, "connected")
	inputW.Close()
	select {
	case exit := <-done:
		if exit != 0 {
			t.Fatalf("exit %d", exit)
		}
	case <-time.After(6 * time.Second):
		t.Fatal("helper survived parent EOF")
	}
	outputR.Close()
}
func TestReconnectReusesIdentity(t *testing.T) {
	relay := newRelay(t)
	port, _ := backend(t)
	c := makeConfig(t, relay, port)
	events, stop := launchWorker(t, c)
	defer stop()
	awaitEvent(t, events, "connected")
	relay.mu.Lock()
	conn := relay.current
	relay.mu.Unlock()
	_ = conn.Close()
	awaitEvent(t, events, "retrying")
	awaitEvent(t, events, "connected")
	_ = relay.forward(t)
	relay.mu.Lock()
	defer relay.mu.Unlock()
	if len(relay.keys) < 2 || relay.keys[0] != relay.keys[1] {
		t.Fatal("reconnect changed identity")
	}
}
