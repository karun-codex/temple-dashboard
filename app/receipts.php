<?php
// Receipts (bookings at the counter), receipt links, verify and pay.

const STARS_EN = ['', 'Ashwathi', 'Bharani', 'Karthika', 'Rohini', 'Makayiram', 'Thiruvathira', 'Punartham', 'Pooyam', 'Ayilyam', 'Makam', 'Pooram', 'Uthram', 'Atham', 'Chithira', 'Chothi', 'Vishakham', 'Anizham', 'Thrikketta', 'Moolam', 'Pooradam', 'Uthradam', 'Thiruvonam', 'Avittam', 'Chathayam', 'Pooruruttathi', 'Uthruttathi', 'Revathi'];
const STARS_ML = ['', 'അശ്വതി', 'ഭരണി', 'കാർത്തിക', 'രോഹിണി', 'മകയിരം', 'തിരുവാതിര', 'പുണർതം', 'പൂയം', 'ആയില്യം', 'മകം', 'പൂരം', 'ഉത്രം', 'അത്തം', 'ചിത്തിര', 'ചോതി', 'വിശാഖം', 'അനിഴം', 'തൃക്കേട്ട', 'മൂലം', 'പൂരാടം', 'ഉത്രാടം', 'തിരുവോണം', 'അവിട്ടം', 'ചതയം', 'പൂരുരുട്ടാതി', 'ഉത്തൃട്ടാതി', 'രേവതി'];
const METHODS = ['cash', 'upi', 'card', 'online'];

function receipt_code(array $t, int $fy, int $no): string {
    $p = $t['settings']['receipt']['prefix'] ?? '';
    return ($p ? $p . '-' : '') . sprintf('%02d%02d', $fy % 100, ($fy + 1) % 100) . '-' . $no;
}
function money(int $paise): string { return '₹' . number_format($paise / 100, $paise % 100 ? 2 : 0); }

function receipt_out(array $t, array $r, bool $full = true): array {
    $out = ['id' => (int) $r['id'], 'code' => receipt_code($t, (int) $r['fy'], (int) $r['no']), 'puja_date' => $r['puja_date'],
        'created_at' => $r['created_at'], 'total' => (int) $r['total'], 'method' => $r['method'], 'pay_status' => $r['pay_status'],
        'status' => $r['status'], 'phone' => (string) $r['phone'], 'note' => (string) $r['note'], 'verified_at' => $r['verified_at'],
        'paid_at' => $r['paid_at'], 'cancel_reason' => (string) $r['cancel_reason'], 'by' => $r['by_name'] ?? null,
        'url' => here_url() . '/r/' . $r['token']];
    if (!$full) return $out;
    $people = all('SELECT * FROM receipt_people WHERE receipt_id = ? ORDER BY pos', [$r['id']]);
    $items = all('SELECT * FROM receipt_items WHERE receipt_id = ? ORDER BY id', [$r['id']]);
    $out['people'] = array_map(function ($p) use ($items) {
        return ['id' => (int) $p['id'], 'name' => $p['name'], 'star' => (int) $p['star'],
            'items' => array_values(array_map(fn($i) => ['id' => (int) $i['id'], 'offering_id' => $i['offering_id'] ? (int) $i['offering_id'] : null,
                'name' => $i['name'], 'name_ml' => (string) $i['name_ml'], 'deity' => (string) $i['deity'], 'qty' => (int) $i['qty'],
                'price' => (int) $i['price'], 'amount' => (int) $i['amount'], 'print_mode' => $i['print_mode']],
                array_filter($items, fn($i) => (int) $i['person_id'] === (int) $p['id'])))];
    }, $people);
    return $out;
}
function find_receipt(array $t, int $id): array {
    $r = one('SELECT r.*, u.name by_name FROM receipts r LEFT JOIN users u ON u.id = r.created_by WHERE r.id = ? AND r.temple_id = ?', [$id, $t['id']]);
    if (!$r) fail('Receipt not found.', 404);
    return $r;
}

function api_receipts(array $t, string $method, ?string $id, ?string $act): never {
    $tid = (int) $t['id'];
    if ($method === 'POST' && !$id) {
        $u = staff();
        json_out(['receipt' => receipt_out($t, find_receipt($t, create_receipt($t, $u, body())))]);
    }
    if ($method === 'GET' && !$id) {
        $u = staff();
        $where = 'r.temple_id = ?'; $p = [$tid];
        $qtxt = str($_GET['q'] ?? '', 80);
        if ($qtxt !== '') {
            $digits = preg_replace('/\D/', '', $qtxt);
            $conds = ['r.id IN (SELECT receipt_id FROM receipt_people WHERE temple_id = ? AND name LIKE ?)']; $cp = [$tid, '%' . $qtxt . '%'];
            if (strlen($digits) >= 6) { $conds[] = 'r.phone LIKE ?'; $cp[] = '%' . $digits . '%'; }
            if (preg_match('/(\d+)\s*$/', $qtxt, $m) && strlen($m[1]) <= 7) { $conds[] = 'r.no = ?'; $cp[] = (int) $m[1]; }
            $where .= ' AND (' . implode(' OR ', $conds) . ')'; $p = array_merge($p, $cp);
        } else {
            $date = $_GET['date'] ?? today();
            if (!valid_date($date)) fail('Please pick a valid date.');
            if (($_GET['basis'] ?? '') === 'puja') { $where .= ' AND r.puja_date = ?'; $p[] = $date; }
            else { $where .= ' AND r.created_at >= ? AND r.created_at < ?'; array_push($p, "$date 00:00:00", date('Y-m-d', strtotime("$date +1 day")) . ' 00:00:00'); }
        }
        if (($_GET['status'] ?? '') === 'pending') $where .= " AND r.pay_status = 'pending' AND r.status = 'active'";
        if (!can($u, 'manager') && ($_GET['mine'] ?? '') === '1') { $where .= ' AND r.created_by = ?'; $p[] = $u['id']; }
        $page = max(1, (int) ($_GET['page'] ?? 1)); $per = 50;
        $rows = all("SELECT r.*, u.name by_name FROM receipts r LEFT JOIN users u ON u.id = r.created_by WHERE $where ORDER BY r.id DESC LIMIT " . ($per + 1) . ' OFFSET ' . (($page - 1) * $per), $p);
        $more = count($rows) > $per; $rows = array_slice($rows, 0, $per);
        $ids = array_column($rows, 'id');
        $names = [];
        if ($ids) foreach (all('SELECT receipt_id, name FROM receipt_people WHERE receipt_id IN (' . implode(',', array_map('intval', $ids)) . ') ORDER BY pos') as $n) $names[$n['receipt_id']][] = $n['name'];
        json_out(['receipts' => array_map(fn($r) => receipt_out($t, $r, false) + ['names' => $names[$r['id']] ?? []], $rows), 'more' => $more, 'page' => $page]);
    }
    if (!$id) fail('Not found.', 404);
    $r = find_receipt($t, (int) $id);
    if ($method === 'GET') { staff(); json_out(['receipt' => receipt_out($t, $r)]); }
    if ($method === 'POST' && $act === 'cancel') {
        $u = staff('manager');
        if ($r['status'] === 'cancelled') fail('This receipt is already cancelled.');
        $reason = str(body()['reason'] ?? '', 255);
        if ($reason === '') fail('Please give a short reason.');
        upd('receipts', ['status' => 'cancelled', 'cancelled_at' => now(), 'cancelled_by' => $u['id'], 'cancel_reason' => $reason], 'id = ?', [$r['id']]);
        audit($tid, (int) $u['id'], 'receipt_cancel', (string) $r['id']);
        json_out(['receipt' => receipt_out($t, find_receipt($t, (int) $r['id']))]);
    }
    if ($method === 'POST' && $act === 'paid') {
        $u = staff();
        if ($r['status'] !== 'active') fail('This receipt is cancelled.');
        $m = in_array(body()['method'] ?? '', ['cash', 'upi', 'card']) ? body()['method'] : $r['method'];
        upd('receipts', ['pay_status' => 'paid', 'paid_at' => now(), 'method' => $m], 'id = ?', [$r['id']]);
        audit($tid, (int) $u['id'], 'receipt_paid', (string) $r['id']);
        json_out(['receipt' => receipt_out($t, find_receipt($t, (int) $r['id']))]);
    }
    fail('Not found.', 404);
}

function create_receipt(array $t, array $u, array $in): int {
    $tid = (int) $t['id'];
    $date = $in['puja_date'] ?? today();
    if (!valid_date($date)) fail('Please pick a valid puja date.');
    if ($date < date('Y-m-d', strtotime('-1 day'))) fail('The puja date cannot be in the past.');
    if ($date > date('Y-m-d', strtotime('+400 days'))) fail('The puja date is too far ahead.');
    $method = in_array($in['method'] ?? '', METHODS) ? $in['method'] : 'cash';
    $paid = in_array($method, ['cash', 'card']) || ($method === 'upi' && !empty($in['paid']));
    $phone = norm_phone($in['phone'] ?? '');
    if ($phone !== '' && !phone_ok($phone)) fail('Please check the phone number, or leave it empty.');
    if ($method === 'online' && $phone === '') fail('Add a phone number to send the payment link.');
    $people = array_values((array) ($in['people'] ?? []));
    if (!$people) fail('Add at least one name.');
    if (count($people) > 30) fail('Up to 30 names on one receipt.');
    $offs = [];
    foreach (all('SELECT o.*, d.name dname, d.name_ml dname_ml FROM offerings o LEFT JOIN deities d ON d.id = o.deity_id WHERE o.temple_id = ?', [$tid]) as $o) $offs[(int) $o['id']] = $o;
    $clean = []; $total = 0;
    foreach ($people as $i => $p) {
        $name = str($p['name'] ?? '', 120);
        if ($name === '') fail('Name ' . ($i + 1) . ' is empty.');
        $star = (int) ($p['star'] ?? 0);
        if ($star < 0 || $star > 27) $star = 0;
        $items = [];
        foreach (array_values((array) ($p['items'] ?? [])) as $it) {
            $qty = max(1, min(999, (int) ($it['qty'] ?? 1)));
            $oid = (int) ($it['offering_id'] ?? 0);
            if ($oid) {
                $o = $offs[$oid] ?? null;
                if (!$o || !$o['active']) fail('One of the offerings is no longer on the list. Please refresh.');
                $deity = $o['dname'] ? trim($o['dname'] . ($o['dname_ml'] ? ' / ' . $o['dname_ml'] : '')) : '';
                $items[] = ['offering_id' => $oid, 'name' => $o['name'], 'name_ml' => $o['name_ml'], 'deity' => $deity, 'qty' => $qty, 'price' => (int) $o['price'], 'print_mode' => $o['print_mode']];
            } else {
                // One-off offering typed at the counter.
                $nm = str($it['name'] ?? '', 160);
                $price = (int) round(((float) ($it['price'] ?? 0)) * 100);
                if ($nm === '' || $price < 0 || $price > 10000000) fail('Please check the extra offering name and price.');
                $items[] = ['offering_id' => null, 'name' => $nm, 'name_ml' => '', 'deity' => '', 'qty' => $qty, 'price' => $price, 'print_mode' => ($it['print_mode'] ?? '') === 'separate' ? 'separate' : 'combined'];
            }
        }
        if (!$items) fail("Choose at least one offering for $name.");
        if (count($items) > 60) fail('Too many offerings for one name.');
        foreach ($items as &$it) { $it['amount'] = $it['qty'] * $it['price']; $total += $it['amount']; } unset($it);
        $clean[] = ['name' => $name, 'star' => $star, 'items' => $items];
    }
    $fy = fy_of(today());
    return tx(function () use ($t, $tid, $u, $date, $method, $paid, $phone, $clean, $total, $fy, $in) {
        q(insert_ignore() . ' INTO counters (temple_id, fy, next) VALUES (?, ?, 0)', [$tid, $fy]);
        q('UPDATE counters SET next = next + 1 WHERE temple_id = ? AND fy = ?', [$tid, $fy]);
        $no = (int) val('SELECT next FROM counters WHERE temple_id = ? AND fy = ?', [$tid, $fy]);
        $rid = ins('receipts', ['temple_id' => $tid, 'fy' => $fy, 'no' => $no, 'puja_date' => $date, 'created_at' => now(), 'created_by' => $u['id'],
            'total' => $total, 'method' => $method, 'pay_status' => $paid ? 'paid' : 'pending', 'status' => 'active', 'phone' => $phone ?: null,
            'note' => str($in['note'] ?? '', 255) ?: null, 'token' => rand_token(12), 'paid_at' => $paid ? now() : null, 'source' => 'counter']);
        $uses = [];
        foreach ($clean as $pos => $p) {
            $pid = ins('receipt_people', ['receipt_id' => $rid, 'temple_id' => $tid, 'pos' => $pos, 'name' => $p['name'], 'star' => $p['star']]);
            foreach ($p['items'] as $it) {
                ins('receipt_items', ['receipt_id' => $rid, 'temple_id' => $tid, 'person_id' => $pid, 'offering_id' => $it['offering_id'], 'name' => $it['name'],
                    'name_ml' => $it['name_ml'] ?: null, 'deity' => $it['deity'] ?: null, 'qty' => $it['qty'], 'price' => $it['price'], 'amount' => $it['amount'],
                    'print_mode' => $it['print_mode'], 'puja_date' => $date]);
                if ($it['offering_id']) $uses[$it['offering_id']] = ($uses[$it['offering_id']] ?? 0) + $it['qty'];
            }
        }
        foreach ($uses as $oid => $n) q('UPDATE offerings SET uses = uses + ? WHERE id = ?', [$n, $oid]);
        return $rid;
    });
}

// ---------- public receipt link (/r/{token}) ----------
function receipt_by_token(array $t, string $token): ?array {
    if (!preg_match('/^[A-Za-z0-9_-]{8,40}$/', $token)) return null;
    return one('SELECT * FROM receipts WHERE token = ? AND temple_id = ?', [$token, $t['id']]);
}
function public_receipt_api(array $t, string $method, string $token, ?string $act): never {
    $r = receipt_by_token($t, $token);
    if (!$r) fail('This link is not valid.', 404);
    if ($method === 'POST' && $act === 'verify') {
        if (!$r['verified_at']) upd('receipts', ['verified_at' => now()], 'id = ?', [$r['id']]);
        audit((int) $t['id'], null, 'receipt_verified', (string) $r['id']);
        json_out(['ok' => true, 'verified_at' => $r['verified_at'] ?: now()]);
    }
    if ($method === 'POST' && $act === 'order') {
        if ($r['pay_status'] === 'paid' || $r['status'] !== 'active') fail('Nothing to pay on this receipt.');
        [$kid, $sec] = razorpay_keys($t);
        if (!$kid) fail('Online payment is not switched on for this temple.');
        $res = razorpay_call($kid, $sec, 'POST', '/v1/orders', ['amount' => (int) $r['total'], 'currency' => 'INR',
            'receipt' => receipt_code($t, (int) $r['fy'], (int) $r['no']), 'notes' => ['temple' => $t['slug'], 'receipt_id' => (string) $r['id']]]);
        if (empty($res['id'])) fail('Could not start the payment. Please try again in a moment.', 502);
        ins('payments', ['temple_id' => $t['id'], 'receipt_id' => $r['id'], 'provider' => 'razorpay', 'order_id' => $res['id'], 'amount' => $r['total'], 'status' => 'created', 'created_at' => now()]);
        json_out(['key' => $kid, 'order_id' => $res['id'], 'amount' => (int) $r['total'], 'name' => $t['name'], 'description' => receipt_code($t, (int) $r['fy'], (int) $r['no']), 'phone' => (string) $r['phone']]);
    }
    if ($method === 'POST' && $act === 'paid') {
        $in = body();
        [$kid, $sec] = razorpay_keys($t);
        $oid = (string) ($in['razorpay_order_id'] ?? ''); $pid = (string) ($in['razorpay_payment_id'] ?? ''); $sig = (string) ($in['razorpay_signature'] ?? '');
        $pay = one("SELECT * FROM payments WHERE order_id = ? AND receipt_id = ? AND provider = 'razorpay'", [$oid, $r['id']]);
        if (!$kid || !$pay || !hash_equals(hash_hmac('sha256', "$oid|$pid", $sec), $sig)) fail('We could not confirm this payment. If money was taken, the temple will see it shortly.', 400);
        mark_online_paid($t, $r, $pay, $pid);
        json_out(['ok' => true]);
    }
    fail('Not found.', 404);
}
function mark_online_paid(array $t, array $r, array $pay, string $paymentId): void {
    upd('payments', ['payment_id' => $paymentId, 'status' => 'paid', 'updated_at' => now()], 'id = ?', [$pay['id']]);
    if ($r['pay_status'] !== 'paid') upd('receipts', ['pay_status' => 'paid', 'paid_at' => now(), 'method' => 'online'], 'id = ?', [$r['id']]);
    audit((int) $t['id'], null, 'receipt_paid_online', (string) $r['id']);
}
function razorpay_keys(array $t): array {
    $p = $t['settings']['payments'];
    $sec = json_decode(unseal($t['pay']) ?: '{}', true) ?: [];
    if (empty($p['razorpay_on']) || empty($p['razorpay_key_id']) || empty($sec['razorpay_secret'])) return [null, null, null];
    return [$p['razorpay_key_id'], $sec['razorpay_secret'], $sec['webhook_secret'] ?? null];
}
function razorpay_call(string $kid, string $sec, string $method, string $path, array $data = []): array {
    $ch = curl_init('https://api.razorpay.com' . $path);
    curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_USERPWD => "$kid:$sec", CURLOPT_TIMEOUT => 15,
        CURLOPT_CUSTOMREQUEST => $method, CURLOPT_HTTPHEADER => ['Content-Type: application/json'],
        CURLOPT_POSTFIELDS => $method === 'GET' ? null : json_encode($data)]);
    $res = curl_exec($ch);
    curl_close($ch);
    return json_decode((string) $res, true) ?: [];
}
// Razorpay webhook on the temple's own address: /api/razorpay/webhook
function razorpay_webhook(array $t): never {
    [$kid, , $wsec] = razorpay_keys($t);
    $raw = file_get_contents('php://input');
    $sig = $_SERVER['HTTP_X_RAZORPAY_SIGNATURE'] ?? '';
    if (!$wsec || !hash_equals(hash_hmac('sha256', $raw, $wsec), $sig)) fail('Bad signature.', 400);
    $ev = json_decode($raw, true) ?: [];
    $p = $ev['payload']['payment']['entity'] ?? null;
    if (in_array($ev['event'] ?? '', ['payment.captured', 'order.paid']) && $p && !empty($p['order_id'])) {
        $pay = one("SELECT * FROM payments WHERE order_id = ? AND temple_id = ? AND provider = 'razorpay'", [$p['order_id'], $t['id']]);
        if ($pay && (int) $p['amount'] >= (int) $pay['amount']) {
            $r = one('SELECT * FROM receipts WHERE id = ? AND temple_id = ?', [$pay['receipt_id'], $t['id']]);
            if ($r) mark_online_paid($t, $r, $pay, (string) $p['id']);
        }
    }
    json_out(['ok' => true]);
}
