<?php
// Database, helpers, responses, encryption.
date_default_timezone_set('Asia/Kolkata');

function db(): PDO {
    static $pdo = null;
    if ($pdo) return $pdo;
    $c = cfg('db');
    if ($c['driver'] === 'mysql') {
        $pdo = new PDO("mysql:host={$c['host']};dbname={$c['name']};charset=utf8mb4", $c['user'], $c['pass'], [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]);
        $pdo->exec("SET time_zone = '+05:30'");
    } else {
        $dir = dirname($c['path']);
        if (!is_dir($dir)) mkdir($dir, 0775, true);
        $pdo = new PDO('sqlite:' . $c['path'], null, null, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        ]);
        $pdo->exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
    }
    migrate($pdo);
    return $pdo;
}
function is_mysql(): bool { return cfg('db.driver') === 'mysql'; }
function q(string $sql, array $p = []): PDOStatement { $s = db()->prepare($sql); $s->execute($p); return $s; }
function one(string $sql, array $p = []): ?array { $r = q($sql, $p)->fetch(); return $r ?: null; }
function all(string $sql, array $p = []): array { return q($sql, $p)->fetchAll(); }
function val(string $sql, array $p = []) { $r = q($sql, $p)->fetchColumn(); return $r === false ? null : $r; }
function ins(string $table, array $row): int {
    $cols = array_keys($row);
    q("INSERT INTO $table (" . implode(',', $cols) . ') VALUES (' . implode(',', array_fill(0, count($cols), '?')) . ')', array_values($row));
    return (int) db()->lastInsertId();
}
function upd(string $table, array $row, string $where, array $p = []): int {
    $set = implode(',', array_map(fn($c) => "$c = ?", array_keys($row)));
    return q("UPDATE $table SET $set WHERE $where", array_merge(array_values($row), $p))->rowCount();
}
function tx(callable $fn) {
    $pdo = db();
    if (is_mysql()) $pdo->beginTransaction(); else $pdo->exec('BEGIN IMMEDIATE');
    try { $r = $fn(); if (is_mysql()) $pdo->commit(); else $pdo->exec('COMMIT'); return $r; }
    catch (Throwable $e) { if (is_mysql()) { if ($pdo->inTransaction()) $pdo->rollBack(); } else { try { $pdo->exec('ROLLBACK'); } catch (Throwable $x) {} } throw $e; }
}
function insert_ignore(): string { return is_mysql() ? 'INSERT IGNORE' : 'INSERT OR IGNORE'; }

function migrate(PDO $pdo): void {
    $my = cfg('db.driver') === 'mysql';
    $pk = $my ? 'BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT';
    $id = $my ? 'BIGINT UNSIGNED' : 'INTEGER';
    $eng = $my ? ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci' : '';
    $txt = $my ? 'MEDIUMTEXT' : 'TEXT';
    $pdo->exec("CREATE TABLE IF NOT EXISTS meta (k VARCHAR(64) PRIMARY KEY, v TEXT)$eng");
    $ver = (int) ($pdo->query("SELECT v FROM meta WHERE k = 'schema'")->fetchColumn() ?: 0);
    $steps = [
        1 => [
            "CREATE TABLE temples (id $pk, slug VARCHAR(60) NOT NULL UNIQUE, name VARCHAR(160) NOT NULL, status VARCHAR(16) NOT NULL DEFAULT 'active', settings $txt, pay TEXT, created_at DATETIME NOT NULL)$eng",
            "CREATE TABLE temple_domains (id $pk, temple_id $id NOT NULL, host VARCHAR(190) NOT NULL UNIQUE)$eng",
            "CREATE TABLE users (id $pk, temple_id $id NOT NULL, name VARCHAR(120) NOT NULL, phone VARCHAR(20) NOT NULL, role VARCHAR(16) NOT NULL, pass_hash VARCHAR(255), active TINYINT NOT NULL DEFAULT 1, invite_hash VARCHAR(64), invite_expires DATETIME, failed INT NOT NULL DEFAULT 0, locked_until DATETIME, last_login DATETIME, created_at DATETIME NOT NULL, UNIQUE (temple_id, phone))$eng",
            "CREATE TABLE platform_admins (id $pk, name VARCHAR(120) NOT NULL, email VARCHAR(190) NOT NULL UNIQUE, pass_hash VARCHAR(255) NOT NULL, failed INT NOT NULL DEFAULT 0, locked_until DATETIME, created_at DATETIME NOT NULL)$eng",
            "CREATE TABLE sessions (id VARCHAR(64) PRIMARY KEY, kind VARCHAR(10) NOT NULL, user_id $id NOT NULL, temple_id $id, csrf VARCHAR(64) NOT NULL, created_at DATETIME NOT NULL, expires_at DATETIME NOT NULL, last_seen DATETIME NOT NULL, ip VARCHAR(45))$eng",
            "CREATE TABLE deities (id $pk, temple_id $id NOT NULL, name VARCHAR(120) NOT NULL, name_ml VARCHAR(160), sort INT NOT NULL DEFAULT 0, active TINYINT NOT NULL DEFAULT 1)$eng",
            "CREATE TABLE offerings (id $pk, temple_id $id NOT NULL, name VARCHAR(160) NOT NULL, name_ml VARCHAR(200), price INT NOT NULL DEFAULT 0, print_mode VARCHAR(10) NOT NULL DEFAULT 'combined', deity_id $id, category VARCHAR(60), needs_star TINYINT NOT NULL DEFAULT 1, active TINYINT NOT NULL DEFAULT 1, sort INT NOT NULL DEFAULT 0, uses INT NOT NULL DEFAULT 0, created_at DATETIME NOT NULL)$eng",
            "CREATE INDEX off_t ON offerings (temple_id, active)",
            "CREATE TABLE counters (temple_id $id NOT NULL, fy INT NOT NULL, next INT NOT NULL DEFAULT 0, PRIMARY KEY (temple_id, fy))$eng",
            "CREATE TABLE receipts (id $pk, temple_id $id NOT NULL, fy INT NOT NULL, no INT NOT NULL, puja_date DATE NOT NULL, created_at DATETIME NOT NULL, created_by $id, total INT NOT NULL, method VARCHAR(10) NOT NULL, pay_status VARCHAR(10) NOT NULL, status VARCHAR(10) NOT NULL DEFAULT 'active', phone VARCHAR(20), note VARCHAR(255), token VARCHAR(32) NOT NULL UNIQUE, verified_at DATETIME, paid_at DATETIME, cancelled_at DATETIME, cancelled_by $id, cancel_reason VARCHAR(255), source VARCHAR(10) NOT NULL DEFAULT 'counter', UNIQUE (temple_id, fy, no))$eng",
            "CREATE INDEX rc_pd ON receipts (temple_id, puja_date)",
            "CREATE INDEX rc_ca ON receipts (temple_id, created_at)",
            "CREATE INDEX rc_ph ON receipts (temple_id, phone)",
            "CREATE TABLE receipt_people (id $pk, receipt_id $id NOT NULL, temple_id $id NOT NULL, pos INT NOT NULL, name VARCHAR(160) NOT NULL, star INT NOT NULL DEFAULT 0)$eng",
            "CREATE INDEX rp_r ON receipt_people (receipt_id)",
            "CREATE INDEX rp_n ON receipt_people (temple_id, name)",
            "CREATE TABLE receipt_items (id $pk, receipt_id $id NOT NULL, temple_id $id NOT NULL, person_id $id NOT NULL, offering_id $id, name VARCHAR(160) NOT NULL, name_ml VARCHAR(200), deity VARCHAR(160), qty INT NOT NULL DEFAULT 1, price INT NOT NULL, amount INT NOT NULL, print_mode VARCHAR(10) NOT NULL DEFAULT 'combined', puja_date DATE NOT NULL)$eng",
            "CREATE INDEX ri_r ON receipt_items (receipt_id)",
            "CREATE INDEX ri_pd ON receipt_items (temple_id, puja_date)",
            "CREATE TABLE expenses (id $pk, temple_id $id NOT NULL, date DATE NOT NULL, category VARCHAR(80) NOT NULL, description VARCHAR(255), amount INT NOT NULL, method VARCHAR(16) NOT NULL DEFAULT 'cash', paid_to VARCHAR(160), created_by $id, created_at DATETIME NOT NULL)$eng",
            "CREATE INDEX ex_d ON expenses (temple_id, date)",
            "CREATE TABLE payments (id $pk, temple_id $id NOT NULL, receipt_id $id NOT NULL, provider VARCHAR(16) NOT NULL, order_id VARCHAR(80), payment_id VARCHAR(80), amount INT NOT NULL, status VARCHAR(16) NOT NULL, created_at DATETIME NOT NULL, updated_at DATETIME)$eng",
            "CREATE INDEX pay_o ON payments (order_id)",
            "CREATE TABLE audit (id $pk, temple_id $id, user_id $id, action VARCHAR(40) NOT NULL, ref VARCHAR(120), at DATETIME NOT NULL, ip VARCHAR(45))$eng",
            "CREATE INDEX au_t ON audit (temple_id, at)",
        ],
        // Support access: one-use, 2-minute tokens that open a temple's app from the platform console.
        2 => [
            "CREATE TABLE support_tokens (id VARCHAR(64) PRIMARY KEY, temple_id $id NOT NULL, admin_id $id NOT NULL, expires_at DATETIME NOT NULL, used_at DATETIME)$eng",
        ],
    ];
    foreach ($steps as $v => $sqls) {
        if ($v <= $ver) continue;
        foreach ($sqls as $s) $pdo->exec($s);
        $st = $pdo->prepare($my ? "REPLACE INTO meta (k, v) VALUES ('schema', ?)" : "INSERT OR REPLACE INTO meta (k, v) VALUES ('schema', ?)");
        $st->execute([(string) $v]);
    }
}

// ---------- time ----------
function now(): string { return date('Y-m-d H:i:s'); }
function today(): string { return date('Y-m-d'); }
function fy_of(string $date): int { $t = strtotime($date); $y = (int) date('Y', $t); return (int) date('n', $t) >= 4 ? $y : $y - 1; }
function valid_date($d): bool { return is_string($d) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $d) && checkdate((int) substr($d, 5, 2), (int) substr($d, 8, 2), (int) substr($d, 0, 4)); }

// ---------- request / response ----------
function body(): array {
    static $b = null;
    if ($b !== null) return $b;
    $raw = file_get_contents('php://input');
    $b = $raw ? (json_decode($raw, true) ?: []) : [];
    if (!$b && $_POST) $b = $_POST;
    return $b;
}
function json_out($data, int $code = 200): never {
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}
function fail(string $msg, int $code = 400, array $extra = []): never { json_out(['error' => $msg] + $extra, $code); }
function h($s): string { return htmlspecialchars((string) $s, ENT_QUOTES, 'UTF-8'); }
function str($v, int $max = 255): string { $v = trim(preg_replace('/\s+/u', ' ', (string) $v)); return mb_substr($v, 0, $max); }
function rand_token(int $bytes = 16): string { return rtrim(strtr(base64_encode(random_bytes($bytes)), '+/', '-_'), '='); }
function client_ip(): string { return substr($_SERVER['REMOTE_ADDR'] ?? '', 0, 45); }
function norm_phone($p): string {
    $d = preg_replace('/\D/', '', (string) $p);
    if (strlen($d) === 12 && str_starts_with($d, '91')) $d = substr($d, 2);
    if (strlen($d) === 11 && $d[0] === '0') $d = substr($d, 1);
    return $d;
}
function phone_ok(string $d): bool { return (bool) preg_match('/^(?:[6-9]\d{9}|\d{11,15})$/', $d); }
function audit(?int $temple, ?int $user, string $action, string $ref = ''): void {
    try { ins('audit', ['temple_id' => $temple, 'user_id' => $user, 'action' => $action, 'ref' => mb_substr($ref, 0, 120), 'at' => now(), 'ip' => client_ip()]); } catch (Throwable $e) {}
}
function asset(string $p): string { $f = __DIR__ . '/../' . $p; return '/' . $p . (is_file($f) ? '?v=' . filemtime($f) : ''); }

// ---------- encryption for payment keys ----------
function app_key(): string {
    $k = cfg('app_key') ? base64_decode(cfg('app_key')) : '';
    if (strlen($k) === 32) return $k;
    // Local testing only: keep a generated key in storage.
    $f = __DIR__ . '/../storage/app.key';
    if (!is_file($f)) { @mkdir(dirname($f), 0775, true); file_put_contents($f, base64_encode(random_bytes(32))); }
    return base64_decode(trim(file_get_contents($f)));
}
function seal(string $plain): string {
    $n = random_bytes(SODIUM_CRYPTO_SECRETBOX_NONCEBYTES);
    return base64_encode($n . sodium_crypto_secretbox($plain, $n, app_key()));
}
function unseal(?string $box): ?string {
    if (!$box) return null;
    $raw = base64_decode($box);
    $n = substr($raw, 0, SODIUM_CRYPTO_SECRETBOX_NONCEBYTES);
    $r = sodium_crypto_secretbox_open(substr($raw, SODIUM_CRYPTO_SECRETBOX_NONCEBYTES), $n, app_key());
    return $r === false ? null : $r;
}
