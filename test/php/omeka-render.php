<?php
/**
 * The theme's pages, rendered by a running Omeka S.
 *
 *     OMEKA_PATH=/path/to/omeka-s OMEKA_DB_USER=… OMEKA_DB_NAME=… php test/php/omeka-render.php
 *     … php test/php/omeka-render.php --serve     keep the site up afterwards, to look at it
 *
 * omeka-compatibility.php asks Omeka's theme manager whether the theme loads;
 * the PHP and DOM suites render its templates against fakes. Neither runs a
 * template inside Omeka's own request, so a helper core renamed, a variable a
 * controller stopped passing, or a page only the real error handler produces
 * (the 404 page never received $site) reached the live site first. This
 * installs the unpacked release into an EMPTY database, seeds a small English
 * and a small French site, serves them with PHP's built-in server and checks
 * the pages: status, markup, and no PHP warning, notice or deprecation raised
 * from a theme file.
 *
 * The release directory must be disposable and hold the theme as
 * themes/IWAC-theme (OMEKA_THEME overrides the name): config/database.ini and
 * config/local.config.php are rewritten. The database must exist and be empty;
 * nothing is dropped, and a database that already holds tables is refused.
 *
 * Environment: OMEKA_DB_HOST (127.0.0.1), OMEKA_DB_PORT, OMEKA_DB_USER,
 * OMEKA_DB_PASSWORD, OMEKA_DB_NAME, OMEKA_PORT (8099).
 */
declare(strict_types=1);

$omekaPath = rtrim((string) getenv('OMEKA_PATH'), '/\\');
$themeName = getenv('OMEKA_THEME') ?: 'IWAC-theme';
$port = (int) (getenv('OMEKA_PORT') ?: 8099);

// ---- Router: this file is also the built-in server's router script ----------

if (PHP_SAPI === 'cli-server') {
    $path = rawurldecode((string) parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH));
    $file = realpath($omekaPath . $path);
    if ($file !== false && is_file($file) && str_starts_with($file, realpath($omekaPath) . DIRECTORY_SEPARATOR)
        && !in_array(pathinfo($file, PATHINFO_EXTENSION), ['php', 'phtml', 'ini'], true)) {
        return false;
    }
    // Laminas derives the base path from these; the built-in server sets them
    // to the requested path, which would become part of every URL.
    $_SERVER['SCRIPT_NAME'] = $_SERVER['PHP_SELF'] = '/index.php';
    $_SERVER['SCRIPT_FILENAME'] = $omekaPath . '/index.php';
    chdir($omekaPath);
    require $omekaPath . '/index.php';
    return true;
}

// ---- Command line -----------------------------------------------------------

function fail(string $message): never
{
    fwrite(STDERR, $message . "\n");
    exit(2);
}

if ($omekaPath === '' || !is_file($omekaPath . '/vendor/autoload.php')) {
    fail('OMEKA_PATH must point to an unpacked Omeka S release.');
}
if (!is_file("{$omekaPath}/themes/{$themeName}/config/theme.ini")) {
    fail("The theme must be installed as {$omekaPath}/themes/{$themeName}.");
}
$db = [
    'user' => (string) getenv('OMEKA_DB_USER'),
    'password' => (string) getenv('OMEKA_DB_PASSWORD'),
    'dbname' => (string) getenv('OMEKA_DB_NAME'),
    'host' => getenv('OMEKA_DB_HOST') ?: '127.0.0.1',
    'port' => getenv('OMEKA_DB_PORT') ?: '3306',
];
if ($db['user'] === '' || $db['dbname'] === '') {
    fail('OMEKA_DB_USER and OMEKA_DB_NAME name the empty database to install into.');
}
$pdo = new PDO("mysql:host={$db['host']};port={$db['port']};dbname={$db['dbname']}", $db['user'], $db['password']);
if ($pdo->query('SHOW TABLES')->fetchColumn() !== false) {
    fail("Database {$db['dbname']} is not empty; this script only installs into an empty one.");
}
$ini = '';
foreach ($db as $key => $value) {
    $ini .= $key . ' = "' . addcslashes($value, '"\\') . "\"\n";
}
file_put_contents($omekaPath . '/config/database.ini', $ini);

require $omekaPath . '/bootstrap.php';
error_reporting(E_ALL & ~E_DEPRECATED);

// Omeka turns an exception into a plain 500 page and tells only its own log,
// which is off by default. A failed page below quotes it.
$omekaLog = $omekaPath . '/logs/application.log';
file_put_contents($omekaLog, '');
$localConfig = require $omekaPath . '/config/local.config.php';
$localConfig['logger']['log'] = true;
file_put_contents($omekaPath . '/config/local.config.php', '<?php return ' . var_export($localConfig, true) . ";\n");

// ---- Install ----------------------------------------------------------------

$application = Omeka\Mvc\Application::init(require 'application/config/application.config.php');
$services = $application->getServiceManager();
$installer = $services->get('Omeka\Installer');
$installer->registerVars('Omeka\Installation\Task\CreateFirstUserTask',
    ['name' => 'Test', 'email' => 'test@example.com', 'password-confirm' => ['password' => 'test-password-1']]);
$installer->registerVars('Omeka\Installation\Task\AddDefaultSettingsTask', [
    'administrator_email' => 'test@example.com', 'installation_title' => 'Test installation',
    'time_zone' => 'UTC', 'locale' => 'en_US', 'server_url' => '',
]);
if (!$installer->install()) {
    fail("Omeka did not install:\n  " . implode("\n  ", array_map('strval', $installer->getErrors())));
}

// A second boot: the first one ran as "not installed".
$application = Omeka\Mvc\Application::init(require 'application/config/application.config.php');
$services = $application->getServiceManager();
$entityManager = $services->get('Omeka\EntityManager');
$services->get('Omeka\AuthenticationService')->getStorage()
    ->write($entityManager->getRepository('Omeka\Entity\User')->findOneBy(['email' => 'test@example.com']));
$api = $services->get('Omeka\ApiManager');

// ---- Seed -------------------------------------------------------------------

$property = static function (string $term) use ($api): int {
    static $ids = [];
    return $ids[$term] ??= $api->search('properties', ['term' => $term])->getContent()[0]->id();
};
/** term => list of strings, ints (a linked item) or full value arrays, as the API takes them. */
$values = static function (array $byTerm) use ($property): array {
    $data = [];
    foreach ($byTerm as $term => $list) {
        foreach ((array) $list as $value) {
            $data[$term][] = ['property_id' => $property($term)] + (is_int($value)
                ? ['type' => 'resource:item', 'value_resource_id' => $value]
                : ['type' => 'literal', '@value' => $value]);
        }
    }
    return $data;
};
$classId = $api->search('resource_classes', ['term' => 'bibo:Article'])->getContent()[0]->id();
$french = $api->create('items', $values(['dcterms:title' => 'Français', 'dcterms:alternative' => 'fr']))->getContent()->id();
$person = $values(['dcterms:title' => 'Djiguiba Cissé', 'dcterms:description' => 'Imam ivoirien']);
$person['dcterms:description'][0]['@annotation'] = $values(['dcterms:source' => 'Test annotation']);
$personId = $api->create('items', $person)->getContent()->id();
$setId = $api->create('item_sets', $values(['dcterms:title' => 'Le Patriote']) + ['o:is_open' => true])->getContent()->id();
$itemIds = [];
for ($i = 1; $i <= 30; $i++) {
    $itemIds[] = $api->create('items', $values([
        'dcterms:title' => sprintf('Gala de bienfaisance %02d', $i),
        'dcterms:date' => sprintf('2017-12-%02d', $i),
        'dcterms:language' => $french,
        'dcterms:subject' => $personId,
    ]) + [
        'o:resource_class' => ['o:id' => $classId],
        'o:item_set' => [['o:id' => $setId]],
        'o:media' => $i === 1 ? [[
            'o:ingester' => 'html', 'html' => '<p>Transcription</p>',
        ] + $values(['dcterms:title' => 'Page 1'])] : [],
    ])->getContent()->id();
}
$html = static fn (string $body): array => ['o:layout' => 'html', 'o:data' => ['html' => $body]];
foreach ([
    'westafrica' => ['Islam West Africa Collection', 'en_US', 'home', 'browse'],
    'afrique_ouest' => ['Collection Islam Afrique de l’Ouest', 'fr', 'accueil', 'parcourir'],
] as $slug => [$title, $locale, $home, $browse]) {
    $site = $api->create('sites', [
        'o:title' => $title, 'o:slug' => $slug, 'o:theme' => $themeName, 'o:is_public' => true,
        'o:assign_new_items' => true,
        'o:site_item_set' => [['o:item_set' => ['o:id' => $setId]]],
    ])->getContent();
    $pages = [];
    foreach ([$home => 'Home page', $browse => 'Browse page', 'about' => 'About page'] as $pageSlug => $pageTitle) {
        $pages[$pageSlug] = $api->create('site_pages', [
            'o:site' => ['o:id' => $site->id()], 'o:slug' => $pageSlug, 'o:title' => $pageTitle, 'o:is_public' => true,
            'o:layout' => 'grid',
            'o:block' => [
                ['o:layout' => 'pageTitle', 'o:data' => []],
                $html('<h2>Section</h2><p>Prose.</p>'),
                ['o:layout' => 'browsePreview', 'o:data' => [
                    'resource_type' => 'items', 'query' => '', 'limit' => 4, 'components' => [],
                    'heading' => 'Recent items', 'link-text' => 'Browse all',
                ]],
            ],
        ])->getContent()->id();
    }
    $link = static fn (string $pageSlug, array $children = []): array
        => ['type' => 'page', 'data' => ['label' => '', 'id' => $pages[$pageSlug]], 'links' => $children];
    $api->update('sites', $site->id(), [
        'o:homepage' => ['o:id' => $pages[$home]],
        'o:navigation' => [$link($browse, [$link('about')]), $link('about')],
    ], [], ['isPartial' => true]);
    $services->get('Omeka\Settings\Site')->set('locale', $locale, $site->id());
    $services->get('Omeka\Settings\Site')->set('show_value_annotations', 'collapsed', $site->id());
}
// Every item belongs to both sites (assign_new_items only covers later ones).
$services->get('Omeka\Connection')->executeStatement(
    'INSERT IGNORE INTO item_site (item_id, site_id) SELECT i.id, s.id FROM item i CROSS JOIN site s');

// ---- Serve ------------------------------------------------------------------

$log = tempnam(sys_get_temp_dir(), 'omeka-render-');
$server = proc_open(
    [PHP_BINARY, '-d', 'log_errors=1', '-d', 'error_log=' . $log, '-S', "127.0.0.1:{$port}", '-t', $omekaPath, __FILE__],
    [['file', '/dev/null', 'r'], ['file', '/dev/null', 'w'], ['file', '/dev/null', 'w']],
    $pipes, $omekaPath,
    ['OMEKA_PATH' => $omekaPath, 'OMEKA_REPORT_DEPRECATED' => '1', 'PHP_CLI_SERVER_WORKERS' => '4'] + getenv(),
);
register_shutdown_function(static function () use ($server, $log): void {
    proc_terminate($server);
    @unlink($log);
});
/** @return array{0:int, 1:string} */
$get = static function (string $path, array $headers = []) use ($port): array {
    $body = @file_get_contents("http://127.0.0.1:{$port}{$path}", false, stream_context_create(['http' => [
        'ignore_errors' => true, 'follow_location' => 1, 'timeout' => 30, 'header' => $headers,
    ]]));
    $status = 0;
    foreach ($http_response_header ?? [] as $line) {
        if (preg_match('#^HTTP/\S+ (\d+)#', $line, $m)) {
            $status = (int) $m[1];
        }
    }
    // Attribute values arrive entity-encoded down to the slash (escapeHtmlAttr).
    return [$status, html_entity_decode((string) $body, ENT_QUOTES | ENT_HTML5, 'UTF-8')];
};
for ($tries = 0; $tries < 50 && $get('/s/westafrica/page/home')[0] === 0; $tries++) {
    usleep(200_000);
}

// ---- Check ------------------------------------------------------------------

$failures = [];
$checks = 0;
/** GET $path: the status, every needle present, every '!needle' absent. */
$page = static function (string $path, int $status, array $needles, array $headers = []) use ($get, &$failures, &$checks): void {
    [$got, $body] = $get($path, $headers);
    $checks++;
    if ($got !== $status) {
        $failures[] = "{$path}: HTTP {$got}, expected {$status}";
        return;
    }
    foreach ($needles as $needle) {
        $checks++;
        $absent = $needle[0] === '!';
        if (str_contains($body, $absent ? substr($needle, 1) : $needle) === $absent) {
            $failures[] = "{$path}: " . ($absent ? 'prints ' . substr($needle, 1) : "does not print {$needle}");
        }
    }
};
$first = $itemIds[0];
$chrome = ['class="main-header', 'id="menu-drawer"', 'class="main-footer', 'dist/utils.min.js', '</html>'];
$en = '/s/westafrica';
$fr = '/s/afrique_ouest';
$page("{$en}/page/home", 200, [...$chrome, 'is-homepage', '<section class="banner', 'Gala de bienfaisance']);
$page("{$en}/page/browse", 200, [...$chrome, 'class="page-head', 'Recent items']);
$page("{$fr}/page/accueil", 200, [...$chrome, 'lang="fr"', 'Aller au contenu principal']);
$page("{$en}/item", 200, [...$chrome, 'class="browse-controls"', 'Gala de bienfaisance', 'class="pagination']);
$page("{$en}/item?page=2", 200, [...$chrome, 'Gala de bienfaisance']);
$page("{$fr}/item-set", 200, [...$chrome, 'Le Patriote']);
$page("{$en}/item/{$first}", 200, [...$chrome, 'Gala de bienfaisance 01', 'data-property-term="dcterms:subject"', 'lang="fr"']);
$page("{$en}/item/{$personId}", 200, [...$chrome, 'class="annotation-trigger"', 'Test annotation', 'id="linked-resources"']);
$page("{$en}/item/{$personId}?lr_page=2", 200, ['id="linked-resources"']);
$page("{$en}/item/{$personId}?lr_q=Gala", 200, ['id="linked-resources"', 'data-total="30"']);
$page("{$en}/item/{$personId}?lr_page=2", 200, ['id="linked-resources"', '!class="main-header'], ['X-Requested-With: fetch']);
$page("{$en}/item-set/{$setId}", 200, [...$chrome, 'id="item-set-resources"', 'Gala de bienfaisance']);
$page("{$en}/item/search", 200, [...$chrome, 'id="advanced-search"']);
$page("{$en}/index/search?fulltext_search=Gala", 200, [...$chrome, 'Gala']);
// The error pages stay on the site they belong to: `/` is the installation's
// default site, which on the live server is the French one.
foreach (["{$en}/page/no-such-page", "{$en}/item/999999"] as $missing) {
    $page($missing, 404, [...$chrome, 'error-page__title', 'href="/s/westafrica"', "href=\"{$en}/page/browse\" class=\"error-page__button", '!<a href="/" class="error-page__button']);
}
// Named for what they do, by the theme's catalogue over core's "Soumettre" and
// "Traiter".
$page("{$fr}/item", 200, [...$chrome, 'aria-label="Rechercher" title="Rechercher"></button>', 'aria-label="Aller à la page"', '!aria-label="Soumettre"']);
$page("{$fr}/page/absente", 404, [...$chrome, 'Page non trouvée', "href=\"{$fr}/page/parcourir\" class=\"error-page__button"]);

// Anything PHP raised from a theme file. Core's and Laminas' own deprecations
// on a new PHP are theirs to fix.
$raised = [];
foreach (file($log, FILE_IGNORE_NEW_LINES) ?: [] as $line) {
    if (preg_match('/PHP (Warning|Notice|Deprecated|Fatal error|Parse error).*' . preg_quote("/themes/{$themeName}/", '/') . '/', $line)) {
        $raised[(string) preg_replace('/^\[[^]]*\]\s*/', '', $line)] = true;
    }
}
$checks++;
array_push($failures, ...array_keys($raised));

$version = Omeka\Module::VERSION;
if ($failures) {
    fwrite(STDERR, "Omeka {$version} render: " . count($failures) . " failure(s) of {$checks} checks\n\n  ✗ " . implode("\n  ✗ ", $failures) . "\n");
    // Less the 404s this asked for itself.
    preg_match_all('/^(?!.*NotFoundException).*(?:Exception|Error).*$/m', (string) file_get_contents($omekaLog), $logged);
    if ($logged[0]) {
        fwrite(STDERR, "\nOmeka's log:\n  " . implode("\n  ", array_unique($logged[0])) . "\n");
    }
} else {
    echo "Omeka {$version} render: {$checks} checks passed.\n";
}
if (in_array('--serve', $argv, true)) {
    echo "Serving http://127.0.0.1:{$port}{$en} (item {$first}, authority {$personId}, item set {$setId}). Ctrl+C stops it.\n";
    while (proc_get_status($server)['running']) {
        sleep(1);
    }
}
exit($failures ? 1 : 0);
