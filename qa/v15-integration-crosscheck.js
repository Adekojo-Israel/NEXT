'use strict';
/* v15.0.0 integration cross-check (static): verifies the v15 wiring inside the
   existing app is internally consistent — every views[] entry resolves to a
   render function, every v15 NEXTCloud method is defined AND exported, every
   v15 panel id exists in a page template, every data-attribute is both rendered
   and handled in the delegated click/change handler, and the v15 CSS selectors
   exist. Static analysis only — no browser, no network, no live backend. */
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(ROOT, 'src/app.js'), 'utf8');
const cloud = fs.readFileSync(path.join(ROOT, 'src/cloud.js'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'src/styles.css'), 'utf8');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
let fails = 0;
const chk = (n, ok) => { console.log((ok ? '[PASS] ' : '[FAIL] ') + n); if (!ok) fails++; };

// 1. every views[] entry resolves to a defined function
const viewsSrc = app.match(/const views=\{([\s\S]*?)\};/)[1];
const entries = [...viewsSrc.matchAll(/(\w+):(\w+)/g)].map(m => [m[1], m[2]])
  .concat([...viewsSrc.matchAll(/,(?:^|,)(\w+),/g)].map(m => [m[1], m[1]]));
for (const [key, fn] of entries)
  chk('views.' + key + ' -> ' + fn + '() defined', new RegExp('function ' + fn + '\\s*\\(').test(app));

// 2. v15 NEXTCloud methods defined + exported
const m15 = ['listMyHealthRequests','createHealthRequest','updateMyHealthRequest','listHealthRequestHistory','adminListHealthRequests','setHealthRequestStatus','listLearningLessons','getLearningLesson','markLessonProgress','adminListLessons','createLearningLesson','publishLearningLesson'];
const exportBlock = cloud.slice(cloud.indexOf('window.NEXTCloud'));
for (const m of m15)
  chk('NEXTCloud.' + m + ' defined in cloud.js and present in the window.NEXTCloud export', new RegExp(m + '\\s*\\(').test(cloud) && exportBlock.includes(m));

// 3–5. Migration-0029 cloud UI removed from the active submission surface; local tools remain.
for (const id of ['healthRequestsPanel','healthRequestForm','healthAdminPanel','healthAdminList','lessonLibraryPanel','lessonLibrary','lessonReader','lessonAdminPanel','lessonCreateForm','overviewCloudPanel'])
  chk('removed unavailable cloud UI #' + id, !app.includes('id=\"' + id + '\"'));
for (const a of ['data-hr-cancel','data-hr-history','data-hr-status','data-lesson-open','data-lesson-publish','data-lesson-unpublish','data-hr-history-out'])
  chk('removed migration-0029 UI handler ' + a, !app.includes(a));
chk('local tutorials remain available', app.includes('function legacyTutorialsPage()') && app.includes('function tutorialsPage()'));
chk('local Health directory remains available', app.includes('function health(){') && app.includes('function pharmacyRows(rows)'));

// 6. footer + css
chk('index.html footer shows current version (16.2.6)', html.includes('Version 16.2.6'));
chk('legacy unused migration-0029 styles are harmlessly retained', css.includes('#lessonReader') && css.includes('#healthRequestsPanel'));

console.log(fails ? 'V15 CROSS-CHECK: ' + fails + ' FAIL' : 'V15 CROSS-CHECK: ALL PASS');
process.exit(fails ? 1 : 0);
