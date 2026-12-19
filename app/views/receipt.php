<?php
// Public receipt page on the temple's own address: check, confirm, pay.
$r = receipt_by_token($t, $m[1]);
$s = $t['settings'];
header('Cache-Control: no-store');
header('X-Robots-Tag: noindex, nofollow');
if (!$r) { http_response_code(404); }
$rc = $r ? receipt_out($t, $r) : null;
$pay = $s['payments'];
[$rzKey] = $r ? razorpay_keys($t) : [null];
$upi = '';
if ($r && $pay['upi_vpa'] && in_array('upi', $pay['methods'])) {
    $upi = 'upi://pay?' . http_build_query(['pa' => $pay['upi_vpa'], 'pn' => $pay['upi_name'] ?: $t['name'], 'am' => number_format($r['total'] / 100, 2, '.', ''), 'cu' => 'INR', 'tn' => 'Receipt ' . $rc['code']], '', '&', PHP_QUERY_RFC3986);
}
$lang = $s['receipt']['lang'];
$starName = fn(int $n) => $n ? ($lang === 'en' ? STARS_EN[$n] : ($lang === 'ml' ? STARS_ML[$n] : STARS_ML[$n] . ' · ' . STARS_EN[$n])) : '';
$offName = fn(array $i) => $lang === 'en' || !$i['name_ml'] ? $i['name'] : ($lang === 'ml' ? $i['name_ml'] : $i['name_ml'] . ' · ' . $i['name']);
?><!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title><?= $rc ? h('Receipt ' . $rc['code'] . ' · ' . $t['name']) : 'Receipt not found' ?></title>
<meta name="robots" content="noindex, nofollow">
<meta name="theme-color" content="<?= h($s['theme']['primary']) ?>">
<link rel="icon" href="/icon-192.png">
<link rel="stylesheet" href="<?= asset('assets/css/app.css') ?>">
<style>:root{--brand:<?= h($s['theme']['primary']) ?>;--accent:<?= h($s['theme']['accent']) ?>}</style>
</head>
<body class="plain rpage">
<main class="rp">
  <header class="rp-head">
    <?php if ($s['logo']): ?><img class="rp-logo" src="<?= h($s['logo']) ?>" alt="" width="64" height="64"><?php else: ?><span class="lamp" aria-hidden="true"></span><?php endif; ?>
    <?php if ($s['name_ml']): ?><p class="rp-ml" lang="ml"><?= h($s['name_ml']) ?></p><?php endif; ?>
    <h1><?= h($t['name']) ?></h1>
    <?php if ($s['place']): ?><p class="muted"><?= h($s['place']) ?></p><?php endif; ?>
  </header>
<?php if (!$rc): ?>
  <section class="rp-card"><h2>This link is not valid</h2><p>Please ask the temple office to send the receipt again.</p></section>
<?php else: ?>
  <section class="rp-card" id="rp" data-token="<?= h($m[1]) ?>">
    <div class="rp-top">
      <div><p class="eyebrow">Receipt</p><p class="rp-code"><?= h($rc['code']) ?></p></div>
      <div class="rp-pills">
        <?php if ($rc['status'] === 'cancelled'): ?><span class="pill bad">Cancelled</span>
        <?php else: ?>
          <span class="pill <?= $rc['pay_status'] === 'paid' ? 'ok' : 'warn' ?>" id="rp-paid"><?= $rc['pay_status'] === 'paid' ? 'Paid' : 'Not paid yet' ?></span>
          <?php if ($rc['verified_at']): ?><span class="pill ok">Confirmed</span><?php endif; ?>
        <?php endif; ?>
      </div>
    </div>
    <dl class="rp-meta">
      <div><dt>Puja date</dt><dd><?= h(date('D, j M Y', strtotime($rc['puja_date']))) ?></dd></div>
      <div><dt>Booked</dt><dd><?= h(date('j M Y, g:i a', strtotime($rc['created_at']))) ?></dd></div>
    </dl>
    <ol class="rp-people">
      <?php foreach ($rc['people'] as $p): ?>
      <li>
        <p class="rp-name"><?= h($p['name']) ?><?php if ($p['star']): ?> <span class="rp-star" lang="ml"><?= h($starName($p['star'])) ?></span><?php endif; ?></p>
        <ul><?php foreach ($p['items'] as $i): ?><li><span><?= h($offName($i)) ?><?= $i['qty'] > 1 ? ' × ' . $i['qty'] : '' ?></span><span><?= h(money($i['amount'])) ?></span></li><?php endforeach; ?></ul>
      </li>
      <?php endforeach; ?>
    </ol>
    <p class="rp-total"><span>Total</span><strong><?= h(money($rc['total'])) ?></strong></p>
    <?php if ($rc['status'] === 'active'): ?>
      <div class="rp-actions">
        <?php if (!$rc['verified_at']): ?>
          <p class="muted small">Please check the names, stars and offerings.</p>
          <button class="btn primary block" id="rp-verify" type="button">Details are correct</button>
        <?php else: ?>
          <p class="rp-done">✓ You confirmed these details on <?= h(date('j M, g:i a', strtotime($rc['verified_at']))) ?>.</p>
        <?php endif; ?>
        <?php if ($rc['pay_status'] !== 'paid'): ?>
          <div class="rp-pay">
            <h2>Pay <?= h(money($rc['total'])) ?></h2>
            <?php if ($rzKey): ?><button class="btn primary block" id="rp-razorpay" type="button">Pay online (UPI, card, net banking)</button><?php endif; ?>
            <?php if ($upi): ?>
              <a class="btn block" href="<?= h($upi) ?>">Pay with a UPI app</a>
              <figure class="rp-qr"><div id="rp-qr" data-upi="<?= h($upi) ?>"></div><figcaption>Or scan with any UPI app · <?= h($pay['upi_vpa']) ?></figcaption></figure>
              <p class="muted small">After paying by UPI, the temple office will mark this receipt as paid.</p>
            <?php endif; ?>
            <?php if (!$rzKey && !$upi): ?><p class="muted">Please pay at the temple counter.</p><?php endif; ?>
          </div>
        <?php endif; ?>
      </div>
    <?php endif; ?>
  </section>
<?php endif; ?>
  <footer class="rp-foot">
    <?php if ($s['phone']): ?><a href="tel:<?= h(preg_replace('/[^\d+]/', '', $s['phone'])) ?>"><?= h($s['phone']) ?></a><?php endif; ?>
    <?php if ($s['address']): ?><p><?= h($s['address']) ?></p><?php endif; ?>
  </footer>
</main>
<?php if ($rc): ?><script type="module" src="<?= asset('assets/js/receipt-page.js') ?>"></script><?php endif; ?>
</body>
</html>
