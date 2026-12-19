<?php
// Sessions (stored in the database, tied to one temple), sign-in, roles, CSRF.

const ROLES = ['custodian' => 3, 'manager' => 2, 'counter' => 1];
const LOCK_TRIES = 5;
const LOCK_MINUTES = 15;
// Platform support signs in to a temple as a hidden team member with this phone value.
// It is not a number, so nobody can sign in with it; it never shows in the team list.
const SUPPORT_PHONE = 'support';
const SUPPORT_HOURS = 2;
function is_support(array $u): bool { return ($u['phone'] ?? '') === SUPPORT_PHONE; }

function cookie_name(string $kind): string { return $kind === 'platform' ? 'tc_p' : 'tc_s'; }

function session_start_for(string $kind, int $userId, ?int $templeId, ?int $seconds = null): array {
    $token = rand_token(32);
    $csrf = rand_token(24);
    $life = $seconds ?? (int) cfg('session_days', 14) * 86400;
    ins('sessions', [
        'id' => hash('sha256', $token), 'kind' => $kind, 'user_id' => $userId, 'temple_id' => $templeId,
        'csrf' => $csrf, 'created_at' => now(), 'expires_at' => date('Y-m-d H:i:s', time() + $life),
        'last_seen' => now(), 'ip' => client_ip(),
    ]);
    // Host-only cookie: never shared with any other temple's address.
    setcookie(cookie_name($kind), $token, [
        'expires' => time() + $life, 'path' => '/', 'secure' => (bool) cfg('https'),
        'httponly' => true, 'samesite' => 'Lax',
    ]);
    return ['csrf' => $csrf];
}

function current_session(string $kind): ?array {
    static $cache = [];
    if (array_key_exists($kind, $cache)) return $cache[$kind];
    $tok = $_COOKIE[cookie_name($kind)] ?? '';
    if (!$tok || strlen($tok) > 100) return $cache[$kind] = null;
    $s = one('SELECT * FROM sessions WHERE id = ? AND kind = ?', [hash('sha256', $tok), $kind]);
    if (!$s || $s['expires_at'] < now()) return $cache[$kind] = null;
    if ($kind === 'staff') {
        $t = current_temple();
        // A session belongs to exactly one temple. Any other address: not signed in.
        if (!$t || (int) $s['temple_id'] !== (int) $t['id']) return $cache[$kind] = null;
        $u = one('SELECT * FROM users WHERE id = ? AND temple_id = ? AND active = 1', [$s['user_id'], $t['id']]);
    } else {
        if (!is_platform_host()) return $cache[$kind] = null;
        $u = one('SELECT * FROM platform_admins WHERE id = ?', [$s['user_id']]);
    }
    if (!$u) return $cache[$kind] = null;
    if (strtotime($s['last_seen']) < time() - 300) q('UPDATE sessions SET last_seen = ? WHERE id = ?', [now(), $s['id']]);
    $s['user'] = $u;
    return $cache[$kind] = $s;
}

function end_session(string $kind): void {
    $tok = $_COOKIE[cookie_name($kind)] ?? '';
    if ($tok) q('DELETE FROM sessions WHERE id = ?', [hash('sha256', $tok)]);
    setcookie(cookie_name($kind), '', ['expires' => time() - 3600, 'path' => '/', 'secure' => (bool) cfg('https'), 'httponly' => true, 'samesite' => 'Lax']);
}

function check_csrf(array $s): void {
    $h = $_SERVER['HTTP_X_CSRF'] ?? (body()['_csrf'] ?? '');
    if (!is_string($h) || !hash_equals($s['csrf'], $h)) fail('Please reload the page and try again.', 419);
}

// Staff user for this temple, with at least the given role.
function staff(string $min = 'counter'): array {
    $s = current_session('staff');
    if (!$s) fail('Please sign in.', 401);
    if ($_SERVER['REQUEST_METHOD'] !== 'GET') check_csrf($s);
    if ((ROLES[$s['user']['role']] ?? 0) < ROLES[$min]) fail('You do not have permission for this.', 403);
    return $s['user'];
}
function can(array $u, string $min): bool { return (ROLES[$u['role']] ?? 0) >= ROLES[$min]; }

function user_out(array $u): array {
    return ['id' => (int) $u['id'], 'name' => $u['name'], 'phone' => $u['phone'], 'role' => $u['role'], 'active' => (int) $u['active'],
        'invited' => $u['pass_hash'] ? 0 : 1, 'last_login' => $u['last_login'], 'support' => is_support($u)];
}

// /support/{token} on the temple's own address: opens the app as "Platform support" for 2 hours.
function support_enter(array $t, string $tok): never {
    $row = one('SELECT * FROM support_tokens WHERE id = ? AND temple_id = ?', [hash('sha256', $tok), $t['id']]);
    if (!$row || $row['used_at'] || $row['expires_at'] < now()) {
        http_response_code(410); header('Content-Type: text/html; charset=utf-8');
        echo '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Link expired</title><p style="font-family:sans-serif;padding:2rem">This support link has expired or was already used. Open it again from the platform console.</p>';
        exit;
    }
    upd('support_tokens', ['used_at' => now()], 'id = ?', [$row['id']]);
    $u = one('SELECT * FROM users WHERE temple_id = ? AND phone = ?', [$t['id'], SUPPORT_PHONE]);
    if ($u) { $uid = (int) $u['id']; upd('users', ['active' => 1, 'role' => 'custodian', 'last_login' => now()], 'id = ?', [$uid]); }
    else $uid = ins('users', ['temple_id' => $t['id'], 'name' => 'Platform support', 'phone' => SUPPORT_PHONE, 'role' => 'custodian', 'active' => 1, 'last_login' => now(), 'created_at' => now()]);
    session_start_for('staff', $uid, (int) $t['id'], SUPPORT_HOURS * 3600);
    audit((int) $t['id'], $uid, 'support_in', 'admin #' . (int) $row['admin_id']);
    header('Cache-Control: no-store'); header('Location: /counter'); exit;
}

function check_password(array &$row, string $table, string $pass): bool {
    if ($row['locked_until'] && $row['locked_until'] > now()) return false;
    if ($row['pass_hash'] && password_verify($pass, $row['pass_hash'])) {
        q("UPDATE $table SET failed = 0, locked_until = NULL WHERE id = ?", [$row['id']]);
        if (password_needs_rehash($row['pass_hash'], PASSWORD_DEFAULT)) q("UPDATE $table SET pass_hash = ? WHERE id = ?", [password_hash($pass, PASSWORD_DEFAULT), $row['id']]);
        return true;
    }
    $f = (int) $row['failed'] + 1;
    $lock = $f >= LOCK_TRIES ? date('Y-m-d H:i:s', time() + LOCK_MINUTES * 60) : null;
    q("UPDATE $table SET failed = ?, locked_until = ? WHERE id = ?", [$lock ? 0 : $f, $lock, $row['id']]);
    return false;
}
function password_ok(string $p): ?string {
    if (mb_strlen($p) < 8) return 'Use at least 8 characters.';
    if (mb_strlen($p) > 200) return 'That password is too long.';
    return null;
}
