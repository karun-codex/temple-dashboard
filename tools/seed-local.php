<?php
// Local testing only: php tools/seed-local.php
// Creates a sample temple at mahadeva.localhost with staff logins (password temple123),
// a second temple at devi.localhost (to check that logins never cross), and a platform admin.
if (PHP_SAPI !== 'cli') exit("CLI only\n");
require __DIR__ . '/../app/config.php';
if (cfg('db.driver') !== 'sqlite') exit("Refusing: only for the local SQLite database.\n");
require __DIR__ . '/../app/core.php';
require __DIR__ . '/../app/tenant.php';
@unlink(cfg('db.path')); @unlink(cfg('db.path') . '-wal'); @unlink(cfg('db.path') . '-shm');
db();
ins('platform_admins', ['name' => 'Local admin', 'email' => 'admin@example.com', 'pass_hash' => password_hash('platform123', PASSWORD_DEFAULT), 'created_at' => now()]);
function temple(string $slug, string $name, string $ml, string $preset, array $staff, array $offerings): int {
    $s = default_settings();
    $s['name_ml'] = $ml; $s['place'] = 'Sample temple for testing'; $s['theme'] = ['preset' => $preset] + THEMES[$preset]; unset($s['theme']['label']);
    $s['receipt']['header'] = 'ഓം നമഃ ശിവായ'; $s['receipt']['prefix'] = strtoupper(substr($slug, 0, 3));
    $s['payments']['upi_vpa'] = 'sample@upi'; $s['payments']['upi_name'] = $name;
    $tid = ins('temples', ['slug' => $slug, 'name' => $name, 'status' => 'active', 'settings' => json_encode($s, JSON_UNESCAPED_UNICODE), 'created_at' => now()]);
    foreach ($staff as [$n, $ph, $role]) ins('users', ['temple_id' => $tid, 'name' => $n, 'phone' => $ph, 'role' => $role, 'pass_hash' => password_hash('temple123', PASSWORD_DEFAULT), 'active' => 1, 'created_at' => now()]);
    foreach (['Mahadeva' => 'മഹാദേവൻ', 'Ganapathi' => 'ഗണപതി', 'Bhagavathi' => 'ഭഗവതി'] as $en => $m) ins('deities', ['temple_id' => $tid, 'name' => $en, 'name_ml' => $m]);
    foreach ($offerings as $i => [$en, $m, $p, $mode]) ins('offerings', ['temple_id' => $tid, 'name' => $en, 'name_ml' => $m, 'price' => $p * 100, 'print_mode' => $mode, 'sort' => $i, 'created_at' => now()]);
    return $tid;
}
$offs = [['Pushpanjali', 'പുഷ്പാഞ്ജലി', 30, 'combined'], ['Archana', 'അർച്ചന', 20, 'combined'], ['Ganapathi Homam', 'ഗണപതി ഹോമം', 150, 'separate'], ['Neyvilakku', 'നെയ്‌വിളക്ക്', 20, 'combined'],
    ['Palpayasam', 'പാൽപ്പായസം', 60, 'combined'], ['Neypayasam', 'നെയ്‌പ്പായസം', 80, 'combined'], ['Mrityunjaya Homam', 'മൃത്യുഞ്ജയ ഹോമം', 500, 'separate'], ['Bhagavathi Seva', 'ഭഗവതി സേവ', 300, 'separate'],
    ['Dhara', 'ധാര', 50, 'combined'], ['Malar Nivedyam', 'മലർ നിവേദ്യം', 25, 'combined'], ['Thrimadhuram', 'ത്രിമധുരം', 40, 'combined'], ['Unniyappam', 'ഉണ്ണിയപ്പം', 100, 'combined']];
temple('mahadeva', 'Sree Mahadeva Temple', 'ശ്രീ മഹാദേവ ക്ഷേത്രം', 'kumkum', [['Sample Custodian', '9000000001', 'custodian'], ['Sample Manager', '9000000002', 'manager'], ['Sample Counter', '9000000003', 'counter']], $offs);
temple('devi', 'Sree Durga Devi Temple', 'ശ്രീ ദുർഗാദേവി ക്ഷേത്രം', 'thulasi', [['Devi Custodian', '9000000009', 'custodian']], array_slice($offs, 0, 5));
echo "Seeded. Open http://mahadeva.localhost:8080 (9000000001 / temple123) and http://localhost:8080/platform (admin@example.com / platform123)\n";
