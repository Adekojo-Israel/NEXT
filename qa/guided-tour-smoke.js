// NEXT v16.2.6 guided-tour source smoke. Static/source-level checks only;
// this is not a live browser accessibility or end-to-end test.
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const tour = fs.readFileSync(path.join(root, 'src', 'tour.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const app = fs.readFileSync(path.join(root, 'src', 'app.js'), 'utf8');
const styles = fs.readFileSync(path.join(root, 'src', 'styles.css'), 'utf8');
const checks = [];
function check(name, ok) { checks.push([name, !!ok]); }
const pages = ['overview','community','voice','projects','learning','health','workforce','economy','profile'];
check('tour defines all nine primary user journeys', pages.every(page => tour.includes(`page: '${page}'`)));
check('tour is replayable from top bar and Overview', html.includes('id="nextTourLaunch"') && app.includes('data-start-tour'));
check('tour is loaded by the app bootstrap', html.includes("'./src/tour.js'"));
check('tour has progress, back, next, skip and finish controls', ['nextTourProgressBar','data-tour="back"','data-tour="next"','data-tour="skip"','Finish tour'].every(x => tour.includes(x)));
check('tour supports keyboard dismissal and arrow navigation', ['event.key === \'Escape\'','event.key === \'ArrowRight\'','event.key === \'ArrowLeft\''].every(x => tour.includes(x)));
check('tour dialog declares modal semantics and focus handling', tour.includes('aria-modal="true"') && tour.includes("lastFocus.focus()") && tour.includes("root.querySelector('[data-tour=\"next\"]')"));
check('tour first-visit state is device-local and replay does not depend on backend', tour.includes('next.guidedTour.v1') && tour.includes('localStorage.setItem') && !tour.includes('NEXTCloud'));
check('tour visuals include mobile and reduced-motion support', styles.includes('.next-tour-backdrop') && styles.includes('@media(max-width:600px)') && styles.includes('prefers-reduced-motion:reduce'));
let pass = 0;
for (const [name, ok] of checks) { console.log(`[${ok ? 'PASS' : 'FAIL'}] ${name}`); if (ok) pass++; }
console.log(`GUIDED TOUR SOURCE SMOKE: ${pass}/${checks.length} PASS`);
if (pass !== checks.length) process.exit(1);
