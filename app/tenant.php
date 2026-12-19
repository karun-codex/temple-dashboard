<?php
// Which temple is this request for? Decided only by the address (host).

const THEMES = [
    'kumkum'    => ['primary' => '#8c1c13', 'accent' => '#c8962e', 'label' => 'Kumkum'],
    'chandanam' => ['primary' => '#7a4a22', 'accent' => '#d6a24a', 'label' => 'Chandanam'],
    'thulasi'   => ['primary' => '#2c5a37', 'accent' => '#b98f2c', 'label' => 'Thulasi'],
    'kasavu'    => ['primary' => '#2a2520', 'accent' => '#b8892b', 'label' => 'Kasavu'],
    'neelam'    => ['primary' => '#1f3a68', 'accent' => '#d1a032', 'label' => 'Neelam'],
];

const DEFAULT_EXPENSE_CATS = ['Shanthi / priest salary', 'Staff salary', 'Pooja materials', 'Flowers and garlands', 'Oil and ghee', 'Electricity and water', 'Festival (utsavam)', 'Maintenance', 'Annadanam', 'Other'];

function default_settings(): array {
    return [
        'name_ml' => '', 'short' => '', 'caption' => '', 'caption_ml' => '',
        'phone' => '', 'address' => '', 'place' => '',
        'logo' => '', 'hero' => '',
        'theme' => ['preset' => 'kumkum', 'primary' => THEMES['kumkum']['primary'], 'accent' => THEMES['kumkum']['accent']],
        'receipt' => ['lang' => 'both', 'paper' => '80', 'header' => '', 'footer' => '', 'prefix' => '', 'link_qr' => true],
        'ui_lang' => 'ml',
        'expense_categories' => DEFAULT_EXPENSE_CATS,
        'payments' => ['upi_vpa' => '', 'upi_name' => '', 'razorpay_key_id' => '', 'razorpay_on' => false, 'methods' => ['cash', 'upi', 'card']],
    ];
}

function host_name(): string {
    $h = strtolower($_SERVER['HTTP_HOST'] ?? '');
    $h = preg_replace('/:\d+$/', '', $h);
    return preg_replace('/^www\./', '', $h);
}
function is_platform_host(): bool { return host_name() === strtolower(cfg('platform_host')); }

function current_temple(): ?array {
    static $t = false;
    if ($t !== false) return $t;
    $host = host_name();
    $row = one('SELECT t.* FROM temple_domains d JOIN temples t ON t.id = d.temple_id WHERE d.host = ?', [$host]);
    if (!$row) {
        $base = strtolower(cfg('base_domain'));
        if (str_ends_with($host, '.' . $base)) {
            $slug = substr($host, 0, -strlen($base) - 1);
            if (preg_match('/^[a-z0-9-]{2,60}$/', $slug)) $row = one('SELECT * FROM temples WHERE slug = ?', [$slug]);
        }
    }
    if ($row) $row['settings'] = array_replace_recursive(default_settings(), json_decode($row['settings'] ?: '{}', true) ?: []);
    return $t = $row ?: null;
}
function temple_url(array $t): string {
    $scheme = cfg('https') ? 'https' : 'http';
    $d = val('SELECT host FROM temple_domains WHERE temple_id = ? ORDER BY id LIMIT 1', [$t['id']]);
    $host = $d ?: $t['slug'] . '.' . cfg('base_domain');
    $port = (!cfg('https') && isset($_SERVER['SERVER_PORT']) && !in_array($_SERVER['SERVER_PORT'], ['80', '443'])) ? ':' . $_SERVER['SERVER_PORT'] : '';
    return "$scheme://$host$port";
}
// URL on the address the visitor is using now (keeps links on the temple's own domain).
function here_url(): string {
    $scheme = cfg('https') ? 'https' : 'http';
    return $scheme . '://' . ($_SERVER['HTTP_HOST'] ?? 'localhost');
}
function public_temple(array $t): array {
    $s = $t['settings'];
    unset($s['payments']['razorpay_key_id']);
    $s['payments']['razorpay_on'] = !empty($t['settings']['payments']['razorpay_on']) && !empty($t['settings']['payments']['razorpay_key_id']);
    return ['id' => (int) $t['id'], 'slug' => $t['slug'], 'name' => $t['name'], 'status' => $t['status'], 'settings' => $s];
}
function save_settings(array $t, array $s): void {
    upd('temples', ['settings' => json_encode($s, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)], 'id = ?', [$t['id']]);
}
function hex_ok($c): bool { return is_string($c) && preg_match('/^#[0-9a-fA-F]{6}$/', $c); }
