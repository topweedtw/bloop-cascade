# Visual comparison

Baseline: `qa/baselines`, actual: `qa/evidence/2026-11-29-restyle-fix-before`, max diff ratio: 0

| scene | diffPixels | ratio | result | reason |
| --- | --- | --- | --- | --- |
| desktop-battle | 1589 | 0.001226 | FAIL | diff ratio 0.001226 > 0 |
| desktop-endless | 0 | 0.000000 | PASS | - |
| desktop-menu | 0 | 0.000000 | PASS | - |
| desktop-pop-default | 0 | 0.000000 | PASS | - |
| desktop-pop-reduced | 9850 | 0.007600 | FAIL | diff ratio 0.007600 > 0 |
| mobile-battle | 553856 | 0.420659 | FAIL | diff ratio 0.420659 > 0 |
| mobile-endless | 581559 | 0.441699 | FAIL | diff ratio 0.441699 > 0 |
| mobile-menu | 87382 | 0.066367 | FAIL | diff ratio 0.066367 > 0 |
| mobile-pop-default | 699719 | 0.531443 | FAIL | diff ratio 0.531443 > 0 |
| mobile-pop-reduced | 703532 | 0.534339 | FAIL | diff ratio 0.534339 > 0 |

Overall: FAIL
