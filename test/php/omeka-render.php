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
 * from a theme file. It also holds the Linked resources block's own database
 * query to Omeka's API: same records, same order, for whoever is asking.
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
            $data[$term][] = ['property_id' => $property($term)] + match (true) {
                is_array($value) => $value,
                is_int($value) => ['type' => 'resource:item', 'value_resource_id' => $value],
                default => ['type' => 'literal', '@value' => $value],
            };
        }
    }
    return $data;
};
// A topic, and a record for each thing that could set the theme's own query of
// what links to it (helper/LinkedResourcesQuery.php) apart from Omeka's.
$userIds = [];
foreach (['author', 'editor'] as $role) {
    $userIds[$role] = $api->create('users', [
        'o:name' => $role, 'o:email' => "{$role}@example.com", 'o:role' => $role, 'o:is_active' => true,
    ])->getContent()->id();
    $entityManager->find('Omeka\Entity\User', $userIds[$role])->setPassword('test-password-1');
}
$entityManager->flush();
$item = static fn (array $byTerm, array $data = []): int => $api->create('items', $values($byTerm) + $data)->getContent()->id();
$hidden = static fn (string|int $value): array => ['is_public' => false]
    + (is_int($value) ? ['type' => 'resource:item', 'value_resource_id' => $value] : ['type' => 'literal', '@value' => $value]);
$topicId = $item(['dcterms:title' => 'Ramadan']);
$secretId = $item(['dcterms:title' => 'Secret'], ['o:is_public' => false]);
$subject = ['dcterms:subject' => $topicId];
$seenIds = array_map($item, [
    // One day, linked once, three times and twice: Omeka lists the most linked first.
    ['dcterms:title' => 'Un lien', 'dcterms:date' => '2019-05-01'] + $subject,
    ['dcterms:title' => 'Trois liens', 'dcterms:date' => '2019-05-01', 'dcterms:subject' => [$topicId, $topicId], 'dcterms:spatial' => $topicId],
    ['dcterms:title' => 'Deux liens', 'dcterms:date' => '2019-05-01', 'dcterms:spatial' => $topicId] + $subject,
    ['dcterms:title' => 'Année seule', 'dcterms:date' => '2019'] + $subject,
    ['dcterms:title' => 'Sans date'] + $subject,
    ['dcterms:title' => ['Deux dates, deux titres', 'Ramadan 100%'], 'dcterms:date' => ['2018-01-01', '2020-01-01']] + $subject,
    ['dcterms:title' => 'Ramadan 1000 jours'] + $subject,
    ['dcterms:title' => ['Date et titre privés', $hidden('Secret')], 'dcterms:date' => [$hidden('2030-01-01')]] + $subject,
    ['dcterms:title' => ['Titre lié', $topicId]] + $subject,
    ['dcterms:title' => ['Titre lié à une fiche privée', $secretId]] + $subject,
    ['dcterms:title' => ['Titre en ligne', ['type' => 'uri', '@id' => 'https://example.org/ramadan']]] + $subject,
]);
$hiddenIds = [
    'a private link' => $item(['dcterms:title' => 'Lien privé', 'dcterms:subject' => [$hidden($topicId)]]),
    'a private record' => $item(['dcterms:title' => 'Fiche privée'] + $subject, ['o:is_public' => false]),
    "the author's private record" => $item(['dcterms:title' => 'Fiche privée de l’auteur'] + $subject,
        ['o:is_public' => false, 'o:owner' => ['o:id' => $userIds['author']]]),
];
// A media, an item set and a value's annotation link to it too, and are no items.
$api->create('media', ['o:ingester' => 'html', 'html' => '<p>Planche</p>', 'o:item' => ['o:id' => $seenIds[1]]]
    + $values(['dcterms:title' => 'Planche'] + $subject));
$api->create('item_sets', $values(['dcterms:title' => 'Fonds'] + $subject));
$annotated = $values(['dcterms:title' => 'Annotation']);
$annotated['dcterms:title'][0]['@annotation'] = $values($subject);
$api->create('items', $annotated);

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
$siteIds = [];
foreach ([
    'westafrica' => ['Islam West Africa Collection', 'en_US', 'home', 'browse'],
    'afrique_ouest' => ['Collection Islam Afrique de l’Ouest', 'fr', 'accueil', 'parcourir'],
] as $slug => [$title, $locale, $home, $browse]) {
    $site = $api->create('sites', [
        'o:title' => $title, 'o:slug' => $slug, 'o:theme' => $themeName, 'o:is_public' => true,
        'o:assign_new_items' => true,
        'o:site_item_set' => [['o:item_set' => ['o:id' => $setId]]],
    ])->getContent();
    $siteIds[$slug] = $site->id();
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
// But one, and the English site lists only what is its own.
$services->get('Omeka\Connection')->delete('item_site', ['item_id' => $seenIds[0], 'site_id' => $siteIds['westafrica']]);
$services->get('Omeka\Settings\Site')->set('exclude_resources_not_in_site', true, $siteIds['westafrica']);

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
/** @return array{0:int, 1:string, 2:string} the status, the page and a Cookie header for what it set */
$get = static function (string $path, array $headers = [], array $post = []) use ($port): array {
    $body = @file_get_contents("http://127.0.0.1:{$port}{$path}", false, stream_context_create(['http' => [
        'ignore_errors' => true, 'follow_location' => $post ? 0 : 1, 'timeout' => 30, 'header' => $headers,
    ] + ($post ? ['method' => 'POST', 'content' => http_build_query($post)] : [])]));
    $status = 0;
    $cookies = [];
    foreach ($http_response_header ?? [] as $line) {
        if (preg_match('#^HTTP/\S+ (\d+)#', $line, $m)) {
            $status = (int) $m[1];
        } elseif (preg_match('/^Set-Cookie: ([^;]+)/i', $line, $m)) {
            $cookies[] = $m[1];
        }
    }
    // Attribute values arrive entity-encoded down to the slash (escapeHtmlAttr).
    return [$status, html_entity_decode((string) $body, ENT_QUOTES | ENT_HTML5, 'UTF-8'), 'Cookie: ' . implode('; ', $cookies)];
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

// What links to a topic, read from the database directly. Omeka's API is the
// reference: the same items, in the same order, for each reader.
require_once "{$omekaPath}/themes/{$themeName}/helper/LinkedResourcesQuery.php";
$linked = new OmekaTheme\Helper\LinkedResourcesQuery();
$relationIds = [0, $property('dcterms:subject'), $property('dcterms:spatial')];
// A boot for each reader: Doctrine reuses the SQL it wrote for the one before.
// In a function, since Omeka's configuration file sets variables of its own.
$boot = static fn (): object
    => Omeka\Mvc\Application::init(require 'application/config/application.config.php')->getServiceManager();
foreach ([
    'a visitor' => [null, []],
    'an author' => [$userIds['author'], ["the author's private record"]],
    'an editor' => [$userIds['editor'], array_keys($hiddenIds)],
] as $reader => [$userId, $allowed]) {
    $readerServices = $boot();
    $storage = $readerServices->get('Omeka\AuthenticationService')->getStorage();
    $userId ? $storage->write($readerServices->get('Omeka\EntityManager')->find('Omeka\Entity\User', $userId)) : $storage->clear();
    $readerApi = $readerServices->get('Omeka\ApiManager');
    $topic = $readerApi->read('items', $topicId)->getContent();
    $compared = 0;
    $different = [];
    foreach (OmekaTheme\Helper\LinkedResourcesPaging::SORTS as $sortKey => [$sortBy, $sortOrder]) {
        foreach ($relationIds as $relationId) {
            foreach (['', '0', 'ramadan', 'RAMADÀN', '100%', 'secret', '\\'] as $q) {
                foreach ([null, $siteIds['westafrica']] as $siteId) {
                    $rows = [['joiner' => 'and', 'property' => $relationId ?: '', 'type' => 'res', 'text' => (string) $topicId]];
                    if ($q !== '') {
                        $rows[] = ['joiner' => 'and', 'property' => 'dcterms:title', 'type' => 'in', 'text' => $q];
                    }
                    $expected = $readerApi->search('items', ['property' => $rows, 'sort_by' => $sortBy, 'sort_order' => $sortOrder]
                        + ($siteId ? ['site_id' => $siteId] : []), ['returnScalar' => 'id'])->getContent();
                    $compared++;
                    if ($linked->itemIds($topic, $relationId, $q, $sortKey, $siteId) !== array_map('intval', array_values($expected))) {
                        $different[] = "{$sortKey}, relation {$relationId}, search '{$q}', site " . ($siteId ?? 'any');
                    }
                }
            }
        }
    }
    $checks += $compared + 1;
    if ($different) {
        $failures[] = "Linked resources, to {$reader}: " . count($different) . " of {$compared} lists are not the API's, first: {$different[0]}";
    }
    $listed = array_keys(array_intersect($hiddenIds, $linked->itemIds($topic, 0, '', 'date-desc')));
    if ($listed !== $allowed) {
        $failures[] = "Linked resources, to {$reader}: lists " . (implode(', ', $listed) ?: 'nothing hidden') . '; allowed: ' . (implode(', ', $allowed) ?: 'nothing hidden');
    }
}
// The same on the page: to a visitor, on the site that lists only its own
// items, by relation, on core's own page of the block, and to an editor.
$total = static fn (int $n): string => "data-total=\"{$n}\"";
$row = static fn (string $title): string => "data-title=\"{$title}\"";
$public = count($seenIds);
$page("{$fr}/item/{$topicId}", 200, [$total($public), $row('Un lien'), '!Fiche privée', '!Lien privé']);
$page("{$en}/item/{$topicId}", 200, [$total($public - 1), $row('Trois liens'), '!' . $row('Un lien'), '!Fiche privée']);
$page("{$fr}/item/{$topicId}?resource_property=items:{$relationIds[2]}", 200, [$total(2), $row('Trois liens'), $row('Deux liens')]);
$page("{$fr}/item/{$topicId}?resource_property=media:", 200, [$total(1), $row('Planche')]);
$page("{$fr}/item/{$topicId}?resource_property=item_sets:", 200, [$total(1), $row('Fonds')]);
$page("{$fr}/index/{$topicId}/linked-resources", 200, [$total($public), $row('Un lien'), '!Fiche privée']);
[, $login, $session] = $get('/login');
preg_match('/name="loginform_csrf" value="([^"]+)"/', $login, $csrf);
[, , $session] = $get('/login', [$session, 'Content-Type: application/x-www-form-urlencoded'],
    ['email' => 'editor@example.com', 'password' => 'test-password-1', 'loginform_csrf' => $csrf[1] ?? '']);
$page("{$fr}/item/{$topicId}", 200, [$total($public + count($hiddenIds)), $row('Fiche privée'), $row('Lien privé')], [$session]);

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
