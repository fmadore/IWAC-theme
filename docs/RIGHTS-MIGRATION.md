# Rights statements: leaving the RightsStatements module

Issue [#13](https://github.com/fmadore/IWAC-theme/issues/13). The theme draws
rights statements and licences itself (`helper/RightsBadge.php`,
`components/rights-mark`) and reads them by URI, whether a value is still of
the module's `rights_statement` type or an ordinary `uri`. This page is the
data side: converting the stored values so the module can be uninstalled.

## What is stored (2026-12-10)

The module's data type extends core's URI type: the statement's address is in
`value.uri` (legacy `http://rightsstatements.org/vocab/…/1.0/`), its English
name in `value.value`. Counted through the public API:

| | InC | InC-EDU | InC-RUU | none |
|---|---:|---:|---:|---:|
| Newspaper article (template 8) | 9,249 | 7,326 | 41 | 99 |
| Islamic publication (21) | 170 | 1,274 | 57 | 0 |
| YouTube video (23) | 1,758 | — | — | 0 |
| Video recording (19) | 2 | — | 45 | 0 |
| Photograph (15) | — | 30 | — | 0 |
| Document (22) | — | 27 | — | 1 |
| Item sets | 62 | 49 | 15 | — |

19,979 items and 126 item sets; no media, and no `dcterms:license` anywhere.
Templates 4, 8, 9, 15, 19 and 23 restrict `dcterms:rights` to
`rights_statement`; 21 and 22 do not restrict it.

## Order

1. **Install the theme release that carries `RightsBadge`.** From then on the
   pages no longer use the module's markup, whatever the type of the value.
2. **Back up, then convert** (below).
3. **Check** (below).
4. **Uninstall the module.** Only then: core would otherwise still need it to
   edit any value left of its type.

## Back up

```sh
mysqldump --single-transaction <omeka_db> value resource_template_property > rights-before-migration.sql
```

## Inventory (read-only)

```sql
SELECT type, uri, value, COUNT(*) AS n
FROM value WHERE type = 'rights_statement'
GROUP BY type, uri, value;

SELECT rtp.id, rt.label, p.local_name, rtp.data_type
FROM resource_template_property rtp
JOIN resource_template rt ON rt.id = rtp.resource_template_id
JOIN property p ON p.id = rtp.property_id
WHERE rtp.data_type LIKE '%rights_statement%';
```

Expect 20,105 values (19,979 + 126), only the three statements, and six
template rows.

## Convert

```sql
START TRANSACTION;

-- Values: core's URI type, canonical https address, the label kept.
UPDATE value
SET type = 'uri',
    uri = REPLACE(uri, 'http://rightsstatements.org/', 'https://rightsstatements.org/')
WHERE type = 'rights_statement';

-- Templates: dcterms:rights takes a URI.
UPDATE resource_template_property
SET data_type = REPLACE(data_type, '"rights_statement"', '"uri"')
WHERE data_type LIKE '%rights_statement%';

-- Both must be 0 before committing.
SELECT COUNT(*) FROM value WHERE type = 'rights_statement';
SELECT COUNT(*) FROM value WHERE uri LIKE 'http://rightsstatements.org/%';

COMMIT;
```

An SQL update bypasses Omeka's events, so IwacSearch's change journal does not
see it. That is harmless here: its `rights_s` field indexes the label, which
does not change. IWAC-SEO emits the URI as stored, so its JSON-LD `license`
and `rel=license` link turn `https` on their own.

## Check

- A record of each statement on both sites, in light and dark mode: the icon,
  the translated name, the link to `https://rightsstatements.org/vocab/…/1.0/`.
- The API: `"type": "uri"`, `"@id": "https://rightsstatements.org/…"`,
  `"o:label"` unchanged.
- The page head: `<link rel="license" href="https://rightsstatements.org/…">`.
- In the admin, editing an article: `dcterms:rights` shows a URI field with
  the address and its label, and saves.

From then on an editor enters a statement as a URI value: the address
(`https://rightsstatements.org/vocab/InC-EDU/1.0/`) and, as its label, the
statement's English name. The theme recognises the address with or without
`https` or the trailing slash, and translates the name itself.

## Still open (editorial, issue #13)

- the 99 articles and one document with no statement;
- the 143 `InC-RUU` records, against that statement's criteria;
- articles whose statement and full-text visibility disagree (`InC` with
  public `bibo:content`, `InC-EDU` with private);
- the Hugging Face `articles` subset: `rights_uri` and `rights_label` columns.
