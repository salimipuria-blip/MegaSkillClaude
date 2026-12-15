#!/usr/bin/env bash
# IMS Environment Doctor — TASK 02 diagnostic script (AREX 3.0)
# Detects only; prints NO secret values (names only). PASS here does NOT mean IMS is healthy.
set -u
echo "=== IMS ENVIRONMENT DOCTOR ==="
echo "Date: $(date -u +%FT%TZ)"
echo "Directory: $(pwd)"
echo

echo "=== SYSTEM ==="
uname -a
echo "CPUs: $(nproc 2>/dev/null || echo '?')"
free -h 2>/dev/null | sed 's/^/MEM /' || true
df -h . | tail -1 | sed 's/^/DISK /'
echo

echo "=== TOOLCHAIN ==="
for c in git node npm pnpm yarn python3 pip3 docker deno gh jq curl; do
  if command -v "$c" >/dev/null 2>&1; then
    printf '%-8s OK   %s\n' "$c" "$("$c" --version 2>&1 | head -1)"
  else
    printf '%-8s MISSING\n' "$c"
  fi
done
echo

echo "=== PACKAGE MANIFESTS / LOCKFILES (depth<=3) ==="
find . -maxdepth 3 \( -name package.json -o -name package-lock.json -o -name pnpm-lock.yaml \
  -o -name yarn.lock -o -name requirements.txt -o -name pyproject.toml -o -name pytest.ini \
  -o -name wrangler.toml \) ! -path './node_modules/*' | sort
echo

echo "=== INSTALLED DEPENDENCY STATE ==="
for d in infinity-mega-skill hermes lithos fjcod bison-brand-book psk infinity-loop; do
  if [ -d "$d/node_modules" ]; then printf '%-22s node_modules=present\n' "$d"; else printf '%-22s node_modules=absent\n' "$d"; fi
done
python3 -c 'import pytest; print("pytest", pytest.__version__)' 2>/dev/null || echo "pytest  MISSING"
python3 -c 'import yaml; print("pyyaml OK")' 2>/dev/null || echo "pyyaml  MISSING"
echo

echo "=== GIT ==="
git status --short --branch
git rev-parse HEAD
git branch --show-current
git remote -v
echo

echo "=== DEVCONTAINER ==="
if [ -f .devcontainer/devcontainer.json ]; then
  echo "present: .devcontainer/devcontainer.json"
  grep -E '"(forwardPorts|image|postCreateCommand)"' .devcontainer/devcontainer.json || true
else
  echo "absent"
fi
echo

echo "=== REQUIRED PORTS (documented) ==="
echo "5173 vite-dev | 4173 vite-preview | 8787 hermes-wrangler | 3000 psk | 8080 infinity-mega-skill serve (default)"
echo

echo "=== SECRET SAFETY (names only, no values) ==="
env | cut -d= -f1 | sort | grep -Ei 'TOKEN|KEY|SECRET|PASSWORD|DATABASE|API' || echo "(no secret-like env names)"
echo

echo "=== ROOT FILES (depth<=2, excluding .git/node_modules) ==="
find . -maxdepth 2 -type f ! -path './.git/*' ! -path './node_modules/*' | sort | head -300
echo
echo "Doctor discovery completed."
