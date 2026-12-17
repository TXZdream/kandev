KANDEV_TOOLING ?= $(abspath ../../apps/backend)
OUT := $(CURDIR)/dist
PKG := $(OUT)/kandev-plugin-worker-0.1.0.tar.gz
.PHONY: all bundle binaries package-host verify-package-host test e2e check-platform
all: binaries verify-package-host
check-platform:
	@test "$$(go env GOOS)-$$(go env GOARCH)" = linux-amd64 || (echo 'Build on Linux amd64' >&2; exit 1)
	@test "$$(go env CGO_ENABLED)" = 1 || (echo 'Enable cgo for the SQLite relay' >&2; exit 1)
binaries: check-platform
	mkdir -p dist
	go build -trimpath -o dist/ ./cmd/...
package-host: check-platform
	mkdir -p dist/stage/server
	cp manifest.yaml dist/stage/
	CGO_ENABLED=0 go build -trimpath -o dist/stage/server/plugin-linux-amd64 ./server
	cd $(KANDEV_TOOLING) && go run -trimpath ./cmd/plugin-pack -dir "$(OUT)/stage" -out "$(PKG)" -platform-only
verify-package-host: package-host
	cd $(KANDEV_TOOLING) && go run -trimpath ./cmd/plugin-package-verify -archive "$(PKG)" -expected-id kandev-plugin-worker -expected-version 0.1.0
test:
	go test -race ./... -count=1
e2e: all
	KANDEV_WORKER_E2E=1 go test -race -v ./tests/e2e -run '^TestRegisteredWorker$$' -count=1 -timeout 15m
bundle: all
	cp README.md dist/
	cd dist && sha256sum kandev-worker worker-relay $(notdir $(PKG)) README.md > SHA256SUMS
	cd dist && tar czf registered-worker-linux-amd64.tar.gz kandev-worker worker-relay $(notdir $(PKG)) README.md SHA256SUMS
