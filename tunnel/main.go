// BillionArcade 전용 SSHTunnel 브리지. 인증정보는 명령행이 아닌 stdin으로만 받는다.
package main

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"

	"ontech/sshtunnel/pkg/tunnel"
)

type service struct {
	ID   string `json:"id"`
	Port int    `json:"port"`
}
type config struct {
	Version      int       `json:"version"`
	Server       string    `json:"server"`
	User         string    `json:"user"`
	AccessKey    string    `json:"accessKey"`
	Fingerprint  string    `json:"fingerprint"`
	KeyDirectory string    `json:"keyDirectory"`
	Services     []service `json:"services"`
}
type event struct {
	Type         string `json:"type"`
	Service      string `json:"service,omitempty"`
	State        string `json:"state,omitempty"`
	URL          string `json:"url,omitempty"`
	Code         string `json:"code,omitempty"`
	RetrySeconds int    `json:"retrySeconds,omitempty"`
}
type output struct {
	mu  sync.Mutex
	enc *json.Encoder
}

func (o *output) send(v event) { o.mu.Lock(); defer o.mu.Unlock(); _ = o.enc.Encode(v) }

var keyPattern = regexp.MustCompile(`^[a-f0-9]{64}$`)
var userPattern = regexp.MustCompile(`^[A-Za-z0-9_.@-]{1,64}$`)
var fingerprintPattern = regexp.MustCompile(`^SHA256:[A-Za-z0-9+/]{43}$`)

func validate(c config) error {
	if c.Version != 1 || !keyPattern.MatchString(c.AccessKey) || !userPattern.MatchString(c.User) || !fingerprintPattern.MatchString(c.Fingerprint) {
		return errors.New("INVALID_CONFIG")
	}
	host, p, err := net.SplitHostPort(c.Server)
	port, pe := strconv.Atoi(p)
	if err != nil || pe != nil || port < 1 || port > 65535 || host == "" || strings.ContainsAny(host, "/\\\r\n\t @?#") {
		return errors.New("INVALID_SERVER")
	}
	if !filepath.IsAbs(c.KeyDirectory) {
		return errors.New("INVALID_IDENTITY_PATH")
	}
	if len(c.Services) < 1 || len(c.Services) > 2 {
		return errors.New("INVALID_SERVICES")
	}
	seen := map[string]bool{}
	ports := map[int]bool{}
	for _, s := range c.Services {
		if (s.ID != "games" && s.ID != "account") || seen[s.ID] || ports[s.Port] || s.Port < 1 || s.Port > 65535 {
			return errors.New("INVALID_SERVICES")
		}
		seen[s.ID] = true
		ports[s.Port] = true
	}
	if !seen["games"] {
		return errors.New("INVALID_SERVICES")
	}
	return nil
}

// 중계 서버가 보낸 문자열·인증정보를 로그나 브라우저에 그대로 반환하지 않는다.
func errorCode(err error) (string, bool) {
	if err == nil {
		return "DISCONNECTED", false
	}
	m := strings.ToLower(err.Error())
	switch {
	case strings.Contains(m, "fingerprint"):
		return "HOST_KEY_MISMATCH", true
	case strings.Contains(m, "unable to authenticate"), strings.Contains(m, "no supported methods"):
		return "AUTH_FAILED", true
	case strings.Contains(m, "identity"), strings.Contains(m, "access is denied"), strings.Contains(m, "permission denied"):
		return "IDENTITY_ERROR", true
	case strings.Contains(m, "invalid web endpoint"), strings.Contains(m, "invalid tunnel endpoint"):
		return "INVALID_ENDPOINT", true
	case strings.Contains(m, "already"), strings.Contains(m, "in use"):
		return "IDENTITY_IN_USE", false
	case strings.Contains(m, "timeout"):
		return "CONNECT_TIMEOUT", false
	default:
		return "RELAY_UNAVAILABLE", false
	}
}
func wait(ctx context.Context, d time.Duration) bool {
	t := time.NewTimer(d)
	defer t.Stop()
	select {
	case <-ctx.Done():
		return false
	case <-t.C:
		return true
	}
}
func publish(ctx context.Context, c config, s service, out *output) {
	delay := time.Second
	for ctx.Err() == nil {
		out.send(event{Type: "state", Service: s.ID, State: "connecting"})
		session, err := tunnel.Open(ctx, tunnel.Options{
			Server: c.Server, User: c.User, AccessKey: c.AccessKey, Fingerprint: c.Fingerprint,
			Protocol: "http", Target: net.JoinHostPort("127.0.0.1", strconv.Itoa(s.Port)),
			Identity: "billionmanarcade-" + s.ID, Name: "BillionArcade / " + s.ID,
			KeyDirectory: c.KeyDirectory, MaxConnections: 128,
		})
		if ctx.Err() != nil {
			if session != nil {
				_ = session.Close()
			}
			break
		}
		if err == nil {
			endpoint := session.Endpoint()
			u, ue := url.Parse(endpoint.URL)
			if ue != nil || u.Scheme != "https" {
				_ = session.Close()
				out.send(event{Type: "state", Service: s.ID, State: "error", Code: "HTTPS_REQUIRED"})
				return
			}
			connectedAt := time.Now()
			out.send(event{Type: "state", Service: s.ID, State: "connected", URL: endpoint.URL})
			select {
			case <-ctx.Done():
				_ = session.Close()
			case <-session.Done():
			}
			if ctx.Err() != nil {
				break
			}
			err = session.Err()
			if time.Since(connectedAt) > 30*time.Second {
				delay = time.Second
			}
		}
		code, fatal := errorCode(err)
		if fatal {
			out.send(event{Type: "state", Service: s.ID, State: "error", Code: code})
			return
		}
		out.send(event{Type: "state", Service: s.ID, State: "retrying", Code: code, RetrySeconds: int(delay / time.Second)})
		if !wait(ctx, delay) {
			break
		}
		delay *= 2
		if delay > 30*time.Second {
			delay = 30 * time.Second
		}
	}
	out.send(event{Type: "state", Service: s.ID, State: "stopped"})
}
func run(input io.Reader, writer io.Writer) int {
	scanner := bufio.NewScanner(input)
	scanner.Buffer(make([]byte, 4096), 65536)
	out := &output{enc: json.NewEncoder(writer)}
	if !scanner.Scan() {
		return 2
	}
	var c config
	dec := json.NewDecoder(strings.NewReader(scanner.Text()))
	dec.DisallowUnknownFields()
	if dec.Decode(&c) != nil {
		out.send(event{Type: "fatal", Code: "INVALID_CONFIG"})
		return 2
	}
	if err := validate(c); err != nil {
		out.send(event{Type: "fatal", Code: err.Error()})
		return 2
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	// 부모 프로세스가 종료되면 stdin 파이프가 닫히므로 유령 터널을 남기지 않는다.
	go func() {
		for scanner.Scan() {
			var command struct {
				Type string `json:"type"`
			}
			if json.Unmarshal(scanner.Bytes(), &command) == nil && command.Type == "stop" {
				break
			}
		}
		cancel()
	}()
	go func() {
		ticker := time.NewTicker(5 * time.Second)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				out.send(event{Type: "heartbeat"})
			}
		}
	}()
	var group sync.WaitGroup
	for _, s := range c.Services {
		group.Add(1)
		go func(s service) { defer group.Done(); publish(ctx, c, s, out) }(s)
	}
	group.Wait()
	return 0
}
func main() {
	if len(os.Args) == 2 && os.Args[1] == "--version" {
		fmt.Println("BillionArcade Tunnel 1.0.0 / SSHTunnel SDK 1.5.0")
		return
	}
	os.Exit(run(os.Stdin, os.Stdout))
}
