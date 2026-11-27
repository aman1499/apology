/* Inside a gift preview: the editor says which step is open, and the gift
   turns to the screen that step changes.

   The editor posts {type:'dsc-goto', texts, photos, first, step, title}.
   window.__DSC_GOTO__ (set by GiftController::serveExperience) says how this
   gift moves between screens:
     sel   the screens, in order               ('.screen')
     base  number of the first screen           (0 or 1)
     attr  pass this attribute instead of a number ('data-screen')
     mode  'step'   pass msg.step as it is (Bestie World, Miles Apart)
           'hash'   set location.hash to names[n-1], n from "4 · Title"
           'scroll' no screens: scroll to the words instead
           'pager'  a page counter + arrows (nav, open)
           'clicks' tap the thing that opens it (enter, photos)
           'named'  pass the map's value as it is
     names screen names for 'hash'
     map   [[title regex, target], …] wins over guessing from the words
   window.__dscNav(arg) is the gift's own "go to screen" (hooked at serve
   time); window.RAAS.go etc. can be named with `call`. */
(function() {
    'use strict';
    var C = window.__DSC_GOTO__ || {};
    var last = null;

    function norm(s) {
        return String(s || '').toLowerCase()
            .replace(/[‘’`´]/g, "'").replace(/[“”]/g, '"')
            .replace(/…/g, '...').replace(/ /g, ' ')
            .replace(/\s+/g, ' ').trim();
    }

    /* Words worth looking for: placeholders and names split the line. */
    function pieces(texts) {
        var out = [],
            seen = {};
        (texts || []).forEach(function(t) {
            String(t || '').split(/\{\{[^}]*\}\}|\{[a-z0-9_]+\}|\n+|\*/i).forEach(function(p) {
                p = norm(p);
                if (p.length < 4 || /^[\d\s.,:/-]+$/.test(p)) return;
                p = p.slice(0, 44);
                if (!seen[p]) {
                    seen[p] = 1;
                    out.push(p);
                }
            });
        });
        return out.slice(0, 40);
    }

    function nav(arg) {
        var fn = window.__dscNav;
        if (C.call) {
            fn = C.call.split('.').reduce(function(o, k) {
                return o ? o[k] : null;
            }, window);
            var owner = C.call.split('.').slice(0, -1).reduce(function(o, k) {
                return o ? o[k] : null;
            }, window);
            if (typeof fn === 'function') {
                try {
                    fn.call(owner, arg);
                } catch (e) {}
            }
            return;
        }
        if (typeof fn === 'function') {
            try {
                fn(arg);
            } catch (e) {}
        }
    }

    function screens() {
        if (!C.sel) return [];
        try {
            return Array.prototype.slice.call(document.querySelectorAll(C.sel));
        } catch (e) {
            return [];
        }
    }

    /* A setup form inside the template (screen 0 of the older gifts) is not a screen to show. */
    function isForm(el) {
        return el.querySelectorAll('input[type="text"], input:not([type]), textarea').length >= 2;
    }

    function textOf(el) {
        var t = el.textContent || '';
        Array.prototype.forEach.call(el.querySelectorAll('[alt], [aria-label], [data-text], [title]'), function(n) {
            t += ' ' + (n.getAttribute('alt') || '') + ' ' + (n.getAttribute('aria-label') || '') + ' ' + (n.getAttribute('data-text') || '') + ' ' + (n.getAttribute('title') || '');
        });
        return norm(t);
    }

    function bestByText(list, words) {
        var best = -1,
            top = 0;
        list.forEach(function(el, i) {
            if (isForm(el)) return;
            var t = textOf(el),
                score = 0;
            words.forEach(function(w) {
                if (t.indexOf(w) !== -1) score += w.length;
            });
            if (score > top) {
                top = score;
                best = i;
            }
        });
        return best;
    }

    function pictures(el) {
        var n = 0;
        Array.prototype.forEach.call(el.querySelectorAll('img, [data-src], [style*="background-image"], [data-photo], .photo, .polaroid'), function(x) {
            var src = x.getAttribute('src') || x.getAttribute('data-src') || x.getAttribute('style') || '';
            if (/\.svg|data:image\/svg|sticker|icon|emoji|logo/i.test(src)) return;
            n++;
        });
        return n;
    }

    function bestByPictures(list) {
        var best = -1,
            top = 0;
        list.forEach(function(el, i) {
            if (isForm(el)) return;
            var n = pictures(el);
            if (n > top) {
                top = n;
                best = i;
            }
        });
        return best;
    }

    /* Words still drawn in later (a typed letter, a fold that opens): fall
       back to the step's title against each screen's name and headings. */
    var STOP = /^(variety|colour|color|theme|sound|background|music|your|their|them|they|with|that|this|what|when|from|line|lines|card|cards|field|fields|each|under|after|before|first|last|little|short|optional|gift|most|edited|words|three|four|five|six|seven|eight|nine|text|note|and|the)$/;

    function bestByTitle(list, title) {
        var words = norm(title).replace(/[^a-z\s]/g, ' ').split(' ').filter(function(w) {
                return w.length >= 4 && !STOP.test(w);
            })
            .map(function(w) {
                return w.replace(/(ies|es|s)$/, '');
            });
        if (!words.length) return -1;
        var best = -1,
            top = 0;
        list.forEach(function(el, i) {
            if (isForm(el)) return;
            var name = norm((el.id || '') + ' ' + (typeof el.className === 'string' ? el.className : '') + ' ' +
                (el.getAttribute('data-name') || '') + ' ' + (el.getAttribute('aria-label') || '') + ' ' + (el.getAttribute('data-screen') || ''));
            var heads = norm(Array.prototype.map.call(el.querySelectorAll('h1, h2, h3, .title, .kicker, .eyebrow'), function(h) {
                return h.textContent;
            }).join(' '));
            var score = 0;
            words.forEach(function(w) {
                if (name.indexOf(w) !== -1) score += 3;
                if (heads.indexOf(w) !== -1) score += 2;
            });
            if (score > top) {
                top = score;
                best = i;
            }
        });
        return best;
    }

    function firstScreen(list) {
        for (var i = 0; i < list.length; i++)
            if (!isForm(list[i])) return i;
        return -1;
    }

    /* No screens: find the words on the page and scroll to them. */
    function scrollToWords(words) {
        if (!words.length || !document.body) return false;
        var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null);
        var best = null,
            top = 0,
            node;
        while ((node = walker.nextNode())) {
            var p = node.parentElement;
            if (!p || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(p.tagName) || p.closest('#dscPreviewMark')) continue;
            var t = norm(node.nodeValue);
            if (t.length < 4) continue;
            for (var i = 0; i < words.length; i++) {
                var w = words[i];
                if (t.indexOf(w) !== -1 || (t.length >= 12 && w.indexOf(t) !== -1)) {
                    var r = p.getBoundingClientRect();
                    if (!r.width && !r.height) continue;
                    if (w.length > top) {
                        top = w.length;
                        best = p;
                    }
                }
            }
        }
        if (!best) return false;
        try {
            best.scrollIntoView({
                block: 'center',
                behavior: 'smooth'
            });
        } catch (e) {
            best.scrollIntoView();
        }
        return true;
    }

    function wait(ms) {
        return new Promise(function(r) {
            setTimeout(r, ms);
        });
    }

    function shown(el) {
        return !!(el && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden');
    }

    /* The title's own entry in C.map, if any: [[regex, target], …]. */
    function mapped(title) {
        var m = C.map || [];
        for (var i = 0; i < m.length; i++) {
            try {
                if (new RegExp(m[i][0], 'i').test(title || '')) return m[i][1];
            } catch (e) {}
        }
        return undefined;
    }

    /* A book with a page counter ("3 / 7") and arrows (Bhai Dooj). */
    async function pager(target, msg) {
        var open = null;
        if (C.open) {
            Array.prototype.some.call(document.querySelectorAll(C.open), function(b) {
                if (shown(b) && new RegExp(C.openText || '.', 'i').test((b.textContent || '').trim())) {
                    open = b;
                    return true;
                }
                return false;
            });
        }
        if (open) {
            open.click();
            await wait(2600);
        }
        if (!target) return;
        for (var n = 0; n < 12 && last === msg; n++) {
            var nav = document.querySelector(C.nav);
            var m = nav && /(\d+)\s*\/\s*(\d+)/.exec(nav.textContent || '');
            if (!m) return;
            var at = +m[1];
            if (at === target) return;
            var btns = nav.querySelectorAll('button');
            var b = at < target ? btns[btns.length - 1] : btns[0];
            if (!b || b.disabled) return;
            b.click();
            await wait(650);
        }
    }

    /* A desktop or a map of things to tap (Little World, Our Little World). */
    async function clicks(target, msg) {
        if (target === 'stay') return;
        var enter = C.enter ? document.querySelector(C.enter) : null;
        if (enter && shown(enter)) {
            enter.click();
            await wait(2200);
        }
        if (last !== msg || !target || target === 'top') return;
        Array.prototype.forEach.call(document.querySelectorAll('dialog[open]'), function(d) {
            try {
                d.close();
            } catch (e) {}
        });
        var b = document.querySelector(target);
        if (b) b.click();
    }

    function go(msg) {
        last = msg;
        var words = pieces(msg.texts);
        var hit = mapped(msg.title);

        if (C.mode === 'pager') {
            if (msg.first || hit !== undefined) pager(msg.first ? 0 : hit, msg);
            return;
        }
        if (C.mode === 'clicks') {
            if (hit !== undefined) clicks(hit, msg);
            else if (msg.photos && C.photos) clicks(C.photos, msg);
            return;
        }
        if (C.mode === 'named') {
            if (hit !== undefined) nav(hit);
            return;
        }
        if (C.mode === 'step') {
            if (typeof msg.step === 'number') nav(msg.step);
            return;
        }
        if (C.mode === 'hash') {
            var m = /^\s*(\d+)\s*[·.]/.exec(msg.title || '');
            var name = m && C.names ? C.names[+m[1] - 1] : '';
            if (msg.first && C.names) name = C.names[0];
            if (name && location.hash !== '#' + name) location.hash = name;
            return;
        }

        var list = screens();
        if (!list.length || C.mode === 'scroll') {
            if (typeof hit === 'string') {
                var t = document.querySelector(hit);
                if (t) {
                    t.scrollIntoView({
                        block: 'start',
                        behavior: 'smooth'
                    });
                    return;
                }
            }
            if (msg.first) {
                try {
                    window.scrollTo({
                        top: 0,
                        behavior: 'smooth'
                    });
                } catch (e) {
                    window.scrollTo(0, 0);
                }
                return;
            }
            if (!scrollToWords(words) && msg.photos) {
                var pic = document.querySelector('img:not([src$=".svg"])');
                if (pic) pic.scrollIntoView({
                    block: 'center',
                    behavior: 'smooth'
                });
            }
            return;
        }

        var i = typeof hit === 'number' ? hit : -1;
        if (i < 0 && msg.first) i = firstScreen(list);
        if (i < 0 && words.length) i = bestByText(list, words);
        if (i < 0) i = bestByTitle(list, msg.title);
        if (i < 0 && msg.photos) i = bestByPictures(list);
        if (i < 0 || !list[i]) return;

        var arg = C.attr ? list[i].getAttribute(C.attr) : i + (C.base || 0);
        nav(arg);
        // A screen still mid-turn ignores the call; try once more after it settles.
        setTimeout(function() {
            if (last === msg) nav(arg);
        }, 1100);
    }

    window.addEventListener('message', function(e) {
        var d = e.data;
        if (!d || d.type !== 'dsc-goto') return;
        if (e.origin && e.origin !== location.origin) return;
        go(d);
    });
})();