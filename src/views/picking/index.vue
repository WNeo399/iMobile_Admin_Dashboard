<template>
    <!-- Warehouse picking on a PDA (2026-11-16): full screen, no sidebar. The
         PDA's scanner types into the scan box and presses Enter. -->
    <div :class="['pk', { 'pk-busy': busy }]" @click="refocus" @mousedown="keepFocus">
        <header class="pk-head">
            <div class="pk-title">
                <i class="el-icon-s-order" /> {{ $tp('Picking') }}
                <span v-if="screen === 'pick'" class="pk-timer">{{ elapsed }}</span>
            </div>
            <div class="pk-user">
                <span class="pk-username">{{ username }}</span>
                <!-- English / 中文 (2026-12-16): one tap switches, remembered like the navbar's -->
                <button type="button" class="pk-lang" :title="$i18n.locale === 'zh' ? 'English' : '中文'" @click.stop="switchLang">
                    {{ $i18n.locale === 'zh' ? 'EN' : '中文' }}
                </button>
                <button type="button" class="pk-out" @click.stop="logout">{{ $tp('Log out') }}</button>
            </div>
        </header>

        <div v-if="!allowed" class="pk-center">
            <p>{{ $tp('This account can not pick orders') }}</p>
        </div>

        <template v-else>
            <!-- scan box: every screen but "done" -->
            <!-- finding an order (user 2026-12-16): the box starts empty. A number
                 with no prefix is a sales order; a code with a prefix (mostly
                 scanned) goes by it: SO- sales order, INV- invoice, P package.
                 Nothing touches the box while the scanner types (key by key):
                 the code is read on Enter. -->
            <!-- which system the order is in (user 2026-12-17): InFlow numbers start
                 with SO- too, so the picker says, rather than the code guessing.
                 Remembered on this PDA. One prefix does say it (user 2026-12-30):
                 ISO- is an InFlow order made in the dashboard, so it is found
                 whichever way the switch stands — and the switch stays as it is. -->
            <div v-if="screen !== 'pick' && screen !== 'done'" class="pk-source" role="radiogroup" :aria-label="$tp('Order system')">
                <button v-for="s in sources" :key="s" type="button" role="radio" :aria-checked="String(source === s)"
                    :class="['pk-source-btn', s, { on: source === s }]" @click.stop="setSource(s)">
                    {{ s === 'zoho' ? 'Zoho' : 'InFlow' }}
                </button>
            </div>
            <form v-if="screen !== 'done'" :class="['pk-scan', { 'pk-wide': screen === 'pick', 'pk-under-source': screen !== 'pick' }]" @submit.prevent="onScan">
                <label class="pk-field">
                    <!-- InFlow (user 2026-12-21): every order number starts with SO-, so
                         the box shows it and only the number is typed; hidden once the
                         box starts with a letter (SO- typed / scanned in full, BS_…) -->
                    <span v-if="soPrefix" class="pk-prefix">SO-</span>
                    <input ref="scan" v-model="scanText" :inputmode="keyboard ? 'text' : 'none'" autocomplete="off" autocapitalize="characters"
                        spellcheck="false" :placeholder="screen === 'pick' ? $tp('Scan an item') : source === 'inflow' ? $tp('InFlow order number') : $tp('SO, INV or P number')"
                        :title="screen === 'pick' ? $tp('Scan an item') : $tp('Scan or type the order number')">
                </label>
                <!-- on-screen keyboard on / hidden, remembered on this PDA (2026-12-16) -->
                <button type="button" :class="['pk-kb', { on: keyboard }]" :title="keyboard ? $tp('Hide the on-screen keyboard') : $tp('Show the on-screen keyboard')" @click.stop="toggleKeyboard">
                    <i class="el-icon-edit" />
                </button>
                <!-- never disabled: a disabled submit button makes the browser ignore
                     Enter in the box, i.e. the scanner's Enter (onScan checks instead) -->
                <button type="submit" :class="['pk-go', { dim: busy || !hasCode }]">
                    <i v-if="busy" class="el-icon-loading" /><template v-else>{{ screen === 'pick' ? $tp('Add') : $tp('Find') }}</template>
                </button>
            </form>
            <!-- what the page is waiting for (2026-12-17): searching / opening an
                 order, submitting — the page underneath is dimmed meanwhile -->
            <div v-if="busy" :class="['pk-loading', { 'pk-wide': screen === 'pick' }]">
                <i class="el-icon-loading" /> {{ loading || $tp('Loading…') }}
                <span class="pk-loading-bar" />
            </div>
            <div v-else-if="flash.text" :class="['pk-flash', flash.type, { 'pk-wide': screen === 'pick' }]">{{ flash.text }}</div>

            <!-- ── find ── -->
            <main v-if="screen === 'find'" class="pk-body">
                <div v-if="saved" class="pk-resume" @click.stop="resume">
                    <i class="el-icon-time" />
                    {{ $tp('Unfinished pick: {no} — tap to carry on', { no: saved.order.number }) }}
                    <button type="button" class="pk-link" @click.stop="discardSaved">{{ $tp('Discard') }}</button>
                </div>
                <!-- unfinished picks kept on the server (2026-12-16): carried on from any PDA -->
                <template v-if="serverUnfinished.length">
                    <div class="pk-section">{{ $tp('Unfinished picks') }}</div>
                    <button v-for="u in serverUnfinished" :key="u._id" type="button" class="pk-cand pk-unfinished"
                        @click.stop="open({ source: u.source, id: u.orderId, number: u.orderNumber }, { carryOn: true })">
                        <div class="pk-cand-top">
                            <span>
                                <b>{{ u.orderNumber }}</b> <span :class="['pk-src', u.source]">{{ u.source === 'zoho' ? 'Zoho' : 'InFlow' }}</span>
                                <span v-if="u.heldAt" class="pk-held">{{ $tp('On hold') }}</span>
                                <span v-if="u.reopen" class="pk-held">{{ $tp('Picking again') }}</span>
                            </span>
                            <b>{{ u.totals.picked }} / {{ u.totals.ordered }}</b>
                        </div>
                        <div class="pk-muted pk-ellipsis"><template v-if="u.customer">{{ u.customer }} · </template>{{ $tp('Started {t}', { t: dateTime(u.startedAt) }) }}</div>
                        <div class="pk-carry">
                            {{ $tp('Tap to carry on') }}
                            <span class="pk-link pk-link-inline" role="button" @click.stop="discardUnfinished(u)">{{ $tp('Discard') }}</span>
                        </div>
                    </button>
                </template>
                <div class="pk-section">{{ $tp('My picks today') }}</div>
                <div v-if="!mine.length" class="pk-muted">{{ $tp('None yet') }}</div>
                <div v-for="p in mine" :key="p._id" class="pk-row">
                    <div>
                        <b>{{ p.orderNumber }}</b> <span :class="['pk-src', p.source]">{{ p.source === 'zoho' ? 'Zoho' : 'InFlow' }}</span>
                        <div class="pk-muted">{{ p.customer }}</div>
                    </div>
                    <div class="pk-right">
                        <div>{{ time(p.submittedAt) }}</div>
                        <div :class="p.complete ? 'pk-ok' : 'pk-warn'">{{ p.totals.picked }}/{{ p.totals.ordered }}<template v-if="!p.complete"> · {{ $tp('{n} short', { n: p.totals.short }) }}</template></div>
                    </div>
                </div>
            </main>

            <!-- ── several orders matched ── -->
            <main v-else-if="screen === 'choose'" class="pk-body">
                <div class="pk-section">{{ $tp('Which order?') }}</div>
                <button v-for="c in candidates" :key="c.source + c.id" type="button" class="pk-cand" @click.stop="choose(c)">
                    <div><b>{{ c.number }}</b> <span :class="['pk-src', c.source]">{{ c.source === 'zoho' ? 'Zoho' : 'InFlow' }}</span></div>
                    <div class="pk-muted"><template v-if="c.customer">{{ c.customer }} · </template><template v-if="c.customNumber">{{ c.customNumber }} · </template>{{ c.date }}</div>
                    <div v-if="c.lastPick" class="pk-warn">{{ $tp('Picked by {by} at {t}', { by: c.lastPick.by, t: dateTime(c.lastPick.at) }) }}</div>
                    <div v-if="c.picking && c.picking.by === myName" class="pk-warn">{{ $tp('Your unfinished pick since {t}', { t: time(c.picking.at) }) }}</div>
                    <div v-else-if="c.picking && c.picking.locked" class="pk-warn"><i class="el-icon-lock" /> {{ $tp('Locked — {by} is picking it since {t}', { by: c.picking.by, t: time(c.picking.at) }) }}</div>
                    <div v-else-if="c.picking" class="pk-warn"><i class="el-icon-video-pause" /> {{ c.picking.held ? $tp('On hold — {by} put it aside', { by: c.picking.by }) : $tp('Unfinished — {by} stopped picking', { by: c.picking.by }) }}</div>
                </button>
                <button type="button" class="pk-btn" @click.stop="reset">{{ $tp('Back to search') }}</button>
            </main>

            <!-- ── picking ── -->
            <main v-else-if="screen === 'pick'" class="pk-body pk-picking">
                <!-- desktop (2026-12-17): .pk-side is a side panel (order, warnings,
                     Submit / Exit) next to .pk-lines. On a PDA both boxes vanish
                     (display: contents) and the page is as before. -->
                <!-- a div, not <aside>: the app's global styles give every aside a
                     grey box, padding and a 32px line height -->
                <div class="pk-side">
                <!-- pinned while the lines scroll (2026-12-16): which order, how far -->
                <div class="pk-order">
                    <div class="pk-order-top">
                        <b>{{ order.number }}</b> <span :class="['pk-src', order.source]">{{ order.source === 'zoho' ? 'Zoho' : 'InFlow' }}</span>
                        <span class="pk-count">{{ pickedUnits }} / {{ orderedUnits }}<template v-if="shortUnits"> · <span class="pk-warn">{{ $tp('{n} short', { n: shortUnits }) }}</span></template><template v-if="overUnits"> · <span class="pk-warn">{{ $tp('{n} more than ordered', { n: overUnits }) }}</span></template><template v-if="extraUnits"> · <span class="pk-warn">{{ $tp('{n} not on order', { n: extraUnits }) }}</span></template></span>
                    </div>
                    <div class="pk-progress"><span :style="{ width: progress + '%' }" /></div>
                    <div class="pk-muted pk-ellipsis"><template v-if="order.customer">{{ order.customer }} · </template><template v-if="order.customNumber">{{ order.customNumber }} · </template>{{ $tp('Started {t}', { t: time(startedAt) }) }}</div>
                </div>
                <!-- picked again (2026-12-24): the submitted record, its counts filled in -->
                <div v-if="again" class="pk-again">
                    <i class="el-icon-refresh-right" /> {{ $tp('Pick {n} of this order — last submitted by {by} at {t}', { n: again.n, by: again.prevPicker, t: dateTime(again.prevSubmittedAt) }) }}
                </div>
                <div v-if="previous.length" class="pk-warn pk-prev">
                    <i class="el-icon-warning-outline" /> {{ $tp('Already picked by {by} at {t}', { by: previous[0].picker, t: dateTime(previous[0].submittedAt) }) }}
                </div>
                <div v-for="p in inProgress" :key="p._id" class="pk-warn pk-prev">
                    <i class="el-icon-warning-outline" /> {{ $tp('Also being picked by {by} since {t}', { by: p.picker, t: time(p.startedAt) }) }}
                </div>
                <!-- desktop only (the PDA has the footer) -->
                <div class="pk-side-actions">
                    <button type="button" class="pk-btn pk-primary" :disabled="busy" @click.stop="startSubmit">{{ $tp('Submit pick') }}</button>
                    <button type="button" class="pk-btn" @click.stop="exitPick">{{ $tp('Exit') }}</button>
                </div>
                </div>

                <div class="pk-lines">
                <div v-for="l in sortedLines" :key="l.key" :ref="'line-' + l.key" :class="['pk-line', lineState(l), { hit: l.key === lastHit }]">
                    <div class="pk-line-top">
                        <span class="pk-bin">{{ l.location || $tp('No bin') }}</span>
                        <span class="pk-qty"><b>{{ l.picked }}</b> / {{ l.qty }}</span>
                    </div>
                    <!-- the item's photo (2026-12-17): from the website; tap = large -->
                    <div class="pk-item">
                        <button type="button" class="pk-thumb" :disabled="!hasPhoto(l)" @click.stop="zoomed = l">
                            <img v-if="hasPhoto(l)" :src="l.image" alt="" loading="lazy" decoding="async" @error="$set(l, 'imageBad', true)">
                            <i v-else class="el-icon-picture-outline" />
                        </button>
                        <div class="pk-item-text">
                            <div v-if="l.extra && !l.name" class="pk-name pk-muted">{{ l.looking ? $tp('Looking it up…') : $tp('Not in the stock register') }}</div>
                            <div v-else :class="['pk-name', nameSize(l.name)]">{{ l.name }}</div>
                            <div class="pk-sku">{{ l.sku }}<template v-if="l.barcode && l.barcode !== l.sku"> · {{ l.barcode }}</template></div>
                        </div>
                    </div>
                    <div v-if="l.extra" class="pk-reason">{{ $tp('Not on this order — check it before it goes out') }}</div>
                    <div v-else-if="l.picked > l.qty" class="pk-reason">{{ $tp('{n} more than ordered — check it before it goes out', { n: l.picked - l.qty }) }}</div>
                    <div v-else-if="l.reason && l.picked < l.qty" class="pk-reason">{{ $tp('Short') }}: {{ $tp(l.reason) }}</div>
                    <div class="pk-actions">
                        <button type="button" class="pk-step" :disabled="l.picked <= 0" @click.stop="step(l, -1)">−</button>
                        <!-- more than ordered is allowed (2026-12-17) -->
                        <button type="button" class="pk-step" @click.stop="step(l, 1)">+</button>
                        <template v-if="!l.extra">
                            <button type="button" class="pk-small" :disabled="l.picked >= l.qty" @click.stop="pickAll(l)">{{ $tp('All') }}</button>
                            <button type="button" class="pk-small pk-short-btn" :disabled="l.picked >= l.qty" @click.stop="askShort(l)">{{ $tp('Short') }}</button>
                        </template>
                    </div>
                </div>
                </div>
            </main>

            <!-- ── status (2026-12-16): an order someone else has open (locked), or
                 one already picked — who, when, how much; anyone may look ── -->
            <main v-else-if="screen === 'status' && status" class="pk-body">
                <div class="pk-st-order">
                    <b>{{ status.order.number }}</b> <span :class="['pk-src', status.order.source]">{{ status.order.source === 'zoho' ? 'Zoho' : 'InFlow' }}</span>
                    <div class="pk-muted pk-ellipsis">{{ status.order.customer }}</div>
                </div>

                <div v-if="lockedByOther" class="pk-lock">
                    <div class="pk-lock-title"><i class="el-icon-lock" /> {{ $tp('Locked — {by} is picking this order', { by: status.open.by }) }}</div>
                    <div>{{ $tp('Since {t} · {p} of {n} picked', { t: time(status.open.since), p: status.open.totals.picked, n: status.open.totals.ordered }) }}</div>
                    <div class="pk-muted">{{ $tp('Free again at {t} if nothing more is scanned, or a supervisor can release it', { t: dateTime(status.open.until) }) }}</div>
                </div>

                <!-- someone's pick on hold (or idle past the lock): carried on from here -->
                <div v-if="!lockedByOther && status.open && !status.open.mine" class="pk-hold">
                    <div class="pk-hold-title"><i class="el-icon-video-pause" />
                        {{ status.open.heldAt ? $tp('On hold — {by} put it aside', { by: status.open.by }) : $tp('Unfinished — {by} stopped picking', { by: status.open.by }) }}
                    </div>
                    <div>{{ $tp(status.open.heldAt ? 'On hold since {t} · {p} of {n} picked' : 'Last scan {t} · {p} of {n} picked', { t: dateTime(status.open.heldAt || status.open.lastAt), p: status.open.totals.picked, n: status.open.totals.ordered }) }}</div>
                    <div class="pk-muted">{{ $tp('Open it to carry that pick on, or start over') }}</div>
                </div>

                <template v-if="status.lastPick">
                    <div class="pk-st-head">
                        <div>
                            <b>{{ $tp('Picked by {by}', { by: status.lastPick.picker }) }}</b>
                            <div class="pk-muted">{{ dateTime(status.lastPick.submittedAt) }}<template v-if="status.picks > 1"> · {{ $tp('picked {n} times, this is the latest', { n: status.picks }) }}</template></div>
                        </div>
                        <span :class="['pk-tag', status.lastPick.complete ? 'ok' : 'warn']">
                            {{ status.lastPick.complete ? $tp('Complete') : $tp('{n} short', { n: status.lastPick.totals.short }) }}
                        </span>
                    </div>
                    <div class="pk-count-line">{{ $tp('{p} of {t} picked', { p: status.lastPick.totals.picked, t: status.lastPick.totals.ordered }) }}</div>
                    <div v-for="l in status.lastPick.lines" :key="l.key" :class="['pk-st-line', { short: l.short || l.extra || l.over }]">
                        <div class="pk-line-top">
                            <span class="pk-bin pk-bin-sm">{{ l.location || $tp('No bin') }}</span>
                            <span class="pk-qty-sm"><b>{{ l.picked }}</b> / {{ l.ordered }}</span>
                        </div>
                        <div :class="['pk-name', nameSize(l.name)]">{{ l.name || (l.extra ? $tp('Not in the stock register') : '') }}</div>
                        <div class="pk-sku">{{ l.sku }}</div>
                        <div v-if="l.extra" class="pk-reason">{{ $tp('Not on this order') }}</div>
                        <div v-else-if="l.over" class="pk-reason">{{ $tp('{n} more than ordered', { n: l.over }) }}</div>
                        <div v-else-if="l.short" class="pk-reason">{{ $tp('Short') }}: {{ $tp(l.reason) }}</div>
                    </div>
                </template>
                <div v-else-if="!lockedByOther && !status.open" class="pk-muted">{{ $tp('Not picked yet') }}</div>

                <div class="pk-st-foot">
                    <button type="button" class="pk-btn" @click.stop="reset">{{ $tp('Back to search') }}</button>
                    <button v-if="!lockedByOther" type="button" class="pk-btn pk-primary" :disabled="busy" @click.stop="pickAgain">
                        {{ status.open && !status.open.mine ? $tp('Open the pick') : status.lastPick ? $tp('Pick again') : $tp('Start picking') }}
                    </button>
                </div>
            </main>

            <!-- ── done ── -->
            <main v-else-if="screen === 'done'" class="pk-body pk-center">
                <i class="el-icon-circle-check pk-big-ok" />
                <h3>{{ $tp('Pick submitted') }}</h3>
                <p>{{ done.orderNumber }} · {{ dateTime(done.submittedAt) }}</p>
                <p :class="done.complete ? 'pk-ok' : 'pk-warn'">
                    {{ $tp('{p} of {t} picked', { p: done.totals.picked, t: done.totals.ordered }) }}<template v-if="!done.complete"> · {{ $tp('{n} short', { n: done.totals.short }) }}</template>
                </p>
                <p v-if="done.totals.over" class="pk-warn">{{ $tp('{n} more than ordered', { n: done.totals.over }) }}</p>
                <p v-if="done.totals.extra" class="pk-warn">{{ $tp('{n} not on order', { n: done.totals.extra }) }}</p>
                <!-- picked again (2026-12-24): the same record — which pick, what changed -->
                <div v-if="doneChanges" class="pk-changes">
                    <p class="pk-muted">{{ $tp('Pick {n} of this order', { n: doneChanges.n }) }}<template v-if="!doneChanges.list.length"> · {{ $tp('nothing changed') }}</template></p>
                    <div v-for="(x, i) in doneChanges.list" :key="i" class="pk-change">
                        <b>{{ x.sku || x.name }}</b> {{ x.from }} → {{ x.to }}<template v-if="x.orderedTo != null"> · {{ $tp('ordered {a} → {b}', { a: x.orderedFrom, b: x.orderedTo }) }}</template>
                    </div>
                </div>
                <!-- InFlow: the picked stock leaves Zoho too (2026-12-17) -->
                <p v-if="doneZoho" :class="['pk-zoho', doneZoho.cls]"><i :class="doneZoho.icon" /> {{ doneZoho.text }}</p>
                <!-- an order made in the dashboard: the pick is a batch of its
                     dispatch record (2026-12-30) -->
                <p v-if="doneDispatch" :class="['pk-zoho', doneDispatch.cls]"><i :class="doneDispatch.icon" /> {{ doneDispatch.text }}</p>
                <button type="button" class="pk-btn pk-primary" @click.stop="reset">{{ $tp('Next order') }}</button>
            </main>

            <footer v-if="screen === 'pick'" class="pk-foot">
                <button type="button" class="pk-btn" @click.stop="exitPick">{{ $tp('Exit') }}</button>
                <button type="button" class="pk-btn pk-primary" :disabled="busy" @click.stop="startSubmit">{{ $tp('Submit pick') }}</button>
            </footer>
        </template>

        <!-- a line's photo, large: any tap closes it -->
        <div v-if="zoomed" class="pk-modal pk-zoom" @click.stop="closeZoom">
            <div class="pk-zoom-box">
                <img :src="zoomed.image" alt="">
                <div class="pk-zoom-text">
                    <b>{{ zoomed.location || $tp('No bin') }}</b> · <span class="pk-sku">{{ zoomed.sku }}</span>
                    <div>{{ zoomed.name }}</div>
                </div>
            </div>
        </div>

        <!-- short reason -->
        <div v-if="shortFor" class="pk-modal" @click.stop>
            <div class="pk-sheet">
                <h4>{{ $tp('Why is it short?') }}</h4>
                <p class="pk-muted">{{ shortFor.sku }} · {{ $tp('{n} not picked', { n: shortFor.qty - shortFor.picked }) }}</p>
                <button v-for="r in reasons" :key="r" type="button" :class="['pk-reason-btn', { on: shortFor.reason === r }]" @click="setShort(r)">{{ $tp(r) }}</button>
                <button type="button" class="pk-btn" @click="shortFor = null">{{ $tp('Cancel') }}</button>
            </div>
        </div>

        <!-- submit with short lines -->
        <div v-if="confirmOpen" class="pk-modal" @click.stop>
            <div class="pk-sheet">
                <h4>{{ $tp('{n} line(s) not fully picked', { n: openLines.length }) }}</h4>
                <div v-for="l in openLines" :key="l.key" class="pk-open">
                    <div><b>{{ l.sku }}</b> · {{ l.picked }} / {{ l.qty }}</div>
                    <select v-model="l.reason" class="pk-select">
                        <option value="">{{ $tp('Why is it short?') }}</option>
                        <option v-for="r in reasons" :key="r" :value="r">{{ $tp(r) }}</option>
                    </select>
                </div>
                <div class="pk-sheet-foot">
                    <button type="button" class="pk-btn" @click="confirmOpen = false">{{ $tp('Keep picking') }}</button>
                    <button type="button" class="pk-btn pk-primary" :disabled="busy || openLines.some(l => !l.reason)" @click="submit">{{ $tp('Submit') }}</button>
                </div>
            </div>
        </div>
    </div>
</template>

<script>
import { findPickOrder, startPick, submitPick, sendPickProgress, holdPick, discardPick, getMyPicks, getPickStatus, getOfficeInflowOrder, keepInflowOrder, lookupPickCode } from '@/api/picking'
import { setLanguage } from '@/lang'

// user 2026-12-16: "Damaged" out, "Cancelled" in (the server sends the list too)
const DEFAULT_REASONS = ['Out of stock', 'Cannot find it', 'Cancelled', 'Not a stock item', 'Other']
const codeKey = v => String(v == null ? '' : v).replace(/\s+/g, '').toUpperCase()
// a barcode compared without the leading zeros of a numeric code: a UPC-A
// (12 digits) is the same EAN-13 with a 0 in front, and scanners differ
const barcodeKey = v => { const k = codeKey(v); return /^\d{8,14}$/.test(k) ? k.replace(/^0+/, '') : k }
// Zoho "not deducted" reasons that are not a missing Zoho item
const NOT_A_ZOHO_GAP = ['Already deducted by an earlier pick', 'Not on the order', 'More than ordered']
// the counts sent to the server; a line not on the order goes whole (the
// server can't rebuild it from the order)
const linePayloadOf = lines => (lines || []).map(l => ({
    key: l.key, picked: l.picked, reason: l.picked < l.qty ? l.reason : '', scans: l.scans, taps: l.taps,
    ...(l.extra ? { extra: true, sku: l.sku, name: l.name, location: l.location } : {})
}))

// What a typed / scanned code is looked up as (user 2026-12-16):
//   96615 (no prefix)       → SO-96615, a sales order
//   SO-96615 / SO96615      → SO-96615 (a doubled "SO-SO-" too)
//   INV-159781 / INV159781  → INV-159781, an invoice → its sales order
//   P28979 / P-28979        → P28979, a package → its sales order
//   anything else           → as it is (e.g. an InFlow order number)
// What is looked up: "SO-<number>"; a packing slip (P27505) or an invoice
// (INV-158011) scanned into the box goes as itself.
const orderCode = v => {
    const c = String(v == null ? '' : v).replace(/\s+/g, '').toUpperCase()
    let m
    if (!c) return ''
    if (/^\d+$/.test(c)) return 'SO-' + c
    if ((m = c.match(/^(?:SO-*)+(\d.*)$/))) return 'SO-' + m[1]
    if ((m = c.match(/^INV-*(\d+)$/))) return 'INV-' + m[1]
    if ((m = c.match(/^P-*(\d+)$/))) return 'P' + m[1]
    return c
}
// What an InFlow code is asked for (the office server wants the EXACT order
// number): 261372 / SO261372 / SO-261372 → SO-261372 (short ones also
// zero-padded: 3894 → SO-3894, then SO-003894); anything else — a number
// with a suffix like SO-261381(PO8021), BS_111380 — exactly as scanned.
const inflowNumbers = c => {
    const m = c.match(/^(?:SO-*)?(\d+)$/)
    if (!m) return [c]
    const out = ['SO-' + m[1]]
    if (m[1].length < 6) out.push('SO-' + m[1].padStart(6, '0'))
    return out
}
// An InFlow code as looked up (user 2026-12-21: all InFlow orders start with
// SO-, the box shows it): 261372 → SO-261372; SO-261372 / SO261372 / a
// doubled SO-SO-261372 → one SO-; 261381(PO8021) → SO-261381(PO8021); a
// number with another prefix (BS_111380) → as typed. "SO-" alone → nothing.
const inflowCode = v => {
    const c = codeKey(v)
    const m = c.match(/^(?:SO-*)+(.*)$/)
    if (!m) return /^[A-Z]/.test(c) ? c : c ? 'SO-' + c : ''
    return m[1] ? 'SO-' + m[1] : ''
}
// The system's own order numbers (ISO-10001: an InFlow order made in the
// dashboard — the barcode on its pick sheet) are InFlow orders whichever way
// the switch stands (user 2026-12-30). ISO-10001 / ISO10001 / iso-10001 →
// ISO-10001; anything else → ''.
const isoCode = v => { const m = codeKey(v).match(/^ISO-*(\d{1,9})$/); return m ? 'ISO-' + m[1] : '' }
const KEYBOARD_KEY = 'pick-keyboard'
const SOURCE_KEY = 'pick-source' // the Zoho / InFlow switch on this PDA
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10)

let audio = null
function beep(ok) {
    try {
        audio = audio || new (window.AudioContext || window.webkitAudioContext)()
        const tones = ok ? [[880, 0.08]] : [[220, 0.18], [180, 0.22]]
        let t = audio.currentTime
        for (const [f, d] of tones) {
            const o = audio.createOscillator()
            const g = audio.createGain()
            o.frequency.value = f
            o.type = ok ? 'sine' : 'square'
            g.gain.value = 0.15
            o.connect(g).connect(audio.destination)
            o.start(t)
            o.stop(t + d)
            t += d + 0.05
        }
    } catch (e) { /* no audio */ }
    try { navigator.vibrate && navigator.vibrate(ok ? 40 : [120, 60, 120]) } catch (e) { /* no vibration */ }
}

export default {
    name: 'PickingPda',
    data() {
        return {
            screen: 'find', // find | choose | pick | done
            scanText: '',
            // The box is a normal text box (keyboard on) unless this PDA chose to
            // hide the on-screen keyboard. Hidden (inputmode="none") stopped the
            // user's PDA scanner from typing anything (2026-12-16): many PDA
            // scanners type through Android's keyboard system, not as key
            // presses, and that needs a normal text box.
            keyboard: localStorage.getItem(KEYBOARD_KEY) !== 'hidden',
            // Enter while a lookup was running: done when it ends
            pendingScan: false,
            busy: false,
            loading: '', // the loading banner's words
            flash: { text: '', type: '' },
            flashTimer: null,
            mine: [],
            unfinished: [],
            candidates: [],
            status: null,
            order: null,
            lines: [],
            previous: [],
            inProgress: [],
            reasons: DEFAULT_REASONS,
            startedAt: null,
            // picked again (2026-12-24): { n, prevPicker, prevSubmittedAt } of the record
            again: null,
            clientId: '',
            lastHit: '',
            shortFor: null,
            zoomed: null, // the line whose photo is shown large
            sources: ['zoho', 'inflow'],
            source: localStorage.getItem(SOURCE_KEY) === 'inflow' ? 'inflow' : 'zoho',
            confirmOpen: false,
            done: null,
            saved: null,
            now: Date.now(),
            ticker: null,
            syncTimer: null,
            syncing: null
        }
    },
    computed: {
        username() {
            return this.$store.getters.nickName || this.$store.getters.name || ''
        },
        allowed() {
            return this.$auth.hasPermi('pick:order:pick')
        },
        // the status screen's order is open on someone else's PDA (locked)
        // a submitted InFlow pick's Zoho stock deduction, for the done screen
        doneZoho() {
            const a = this.done && this.done.source === 'inflow' && this.done.zohoAdjustment
            if (!a) return null
            const unlinked = (a.skipped || []).filter(s => !NOT_A_ZOHO_GAP.includes(s.why)).length
            const extra = unlinked ? ' · ' + this.$tp('{n} lines not in Zoho', { n: unlinked }) : ''
            if (a.status === 'done') {
                const units = (a.lines || []).reduce((n, l) => n + l.qty, 0)
                // a re-submit adds back what is no longer picked (2026-12-24)
                const back = (a.returned || []).reduce((n, l) => n + l.qty, 0)
                const parts = []
                if (units || !back) parts.push(this.$tp('Zoho stock deducted: {n} units', { n: units }))
                if (back) parts.push(this.$tp('Zoho stock added back: {n} units', { n: back }))
                return { cls: unlinked ? 'pk-warn' : 'pk-ok', icon: 'el-icon-check', text: parts.join(' · ') + extra }
            }
            if (a.status === 'skipped') return { cls: unlinked ? 'pk-warn' : 'pk-muted', icon: 'el-icon-info', text: this.$tp('Nothing to deduct in Zoho') + extra }
            if (a.status === 'failed') return { cls: 'pk-zoho-err', icon: 'el-icon-warning', text: this.$tp('Zoho stock NOT deducted — a supervisor can retry in Pick Records') }
            return { cls: 'pk-warn', icon: 'el-icon-loading', text: this.$tp('Zoho stock is still being deducted — see Pick Records') }
        },
        // an order picked from its dispatch record (2026-12-30): what the
        // submit did there — a new batch, or a change to this pick's batches
        doneDispatch() {
            const s = this.done && this.done.dispatchSync
            if (!s) return null
            if (s.status === 'failed') return { cls: 'pk-zoho-err', icon: 'el-icon-warning', text: this.$tp('Order Dispatch NOT updated — tell a supervisor') }
            if (s.status !== 'done' || s.unchanged) return null
            if (s.created) return { cls: 'pk-ok', icon: 'el-icon-box', text: this.$tp('Recorded as dispatch batch #{n}', { n: s.batchNo }) }
            return { cls: 'pk-ok', icon: 'el-icon-box', text: this.$tp('Order Dispatch updated') }
        },
        // a re-submit (2026-12-24): which pick of the order, and what changed
        doneChanges() {
            const subs = (this.done && this.done.submits) || []
            const last = subs[subs.length - 1]
            if (!last || subs.length < 2) return null
            return { n: last.n || subs.length, list: last.changes || [] }
        },
        lockedByOther() {
            const o = this.status && this.status.open
            return !!(o && o.locked && !o.mine)
        },
        myName() {
            return this.$store.getters.name || ''
        },
        // the server's unfinished picks, less the one this PDA already holds
        serverUnfinished() {
            const own = this.saved && this.saved.clientId
            return this.unfinished.filter(u => u.clientId !== own)
        },
        storeKey() {
            return 'pick-progress:' + (this.$store.getters.name || '')
        },
        // lines to check first (not on the order / more than ordered), then
        // still to pick (shelf order); finished lines sink
        sortedLines() {
            const check = l => !!(l.extra || l.picked > l.qty)
            return this.lines.slice().sort((a, b) => check(b) - check(a) || (a.picked >= a.qty) - (b.picked >= b.qty) || a.seq - b.seq)
        },
        // the order's own lines make the counts; what was picked beyond them
        // (2026-12-17) is counted apart: more than ordered, not on the order
        ownLines() { return this.lines.filter(l => !l.extra) },
        extraUnits() { return this.lines.filter(l => l.extra).reduce((n, l) => n + l.picked, 0) },
        overUnits() { return this.ownLines.reduce((n, l) => n + Math.max(0, l.picked - l.qty), 0) },
        orderedUnits() { return this.ownLines.reduce((n, l) => n + l.qty, 0) },
        pickedUnits() { return this.ownLines.reduce((n, l) => n + Math.min(l.picked, l.qty), 0) },
        shortUnits() { return this.lines.filter(l => l.reason).reduce((n, l) => n + (l.qty - l.picked), 0) },
        progress() { return this.orderedUnits ? Math.round(100 * this.pickedUnits / this.orderedUnits) : 0 },
        openLines() { return this.lines.filter(l => l.picked < l.qty) },
        elapsed() {
            if (!this.startedAt) return ''
            const s = Math.max(0, Math.floor((this.now - new Date(this.startedAt).getTime()) / 1000))
            const pad = n => String(n).padStart(2, '0')
            // a pick carried on hours later reads 2:05:11, not 125:11
            if (s >= 3600) return `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`
            return `${Math.floor(s / 60)}:${pad(s % 60)}`
        },
        // something to look up
        hasCode() {
            if (this.screen === 'pick') return !!this.scanText.trim()
            return !!(this.source === 'inflow' ? inflowCode(this.scanText) : orderCode(this.scanText))
        },
        // the fixed SO- in the box: InFlow, finding an order, nothing typed yet
        // or a number (a letter typed = the picker writes the prefix)
        soPrefix() {
            return this.source === 'inflow' && this.screen !== 'pick' && this.screen !== 'done' && !/^\s*[A-Za-z]/.test(this.scanText)
        }
    },
    watch: {
        busy(b) {
            if (b || !this.pendingScan) return
            this.pendingScan = false
            const el = this.$refs.scan
            if (el && el.value.trim()) this.onScan()
        },
        screen() {
            this.scanText = ''
            this.refocus()
        }
    },
    created() {
        document.title = 'Picking'
        // a downward swipe on the PDA must not reload the page mid-pick
        this.overscrollWas = document.body.style.overscrollBehaviorY
        document.body.style.overscrollBehaviorY = 'none'
        document.documentElement.style.overscrollBehaviorY = 'none'
        this.loadSaved()
        if (this.allowed) this.loadMine()
        this.ticker = setInterval(() => { this.now = Date.now() }, 1000)
    },
    mounted() {
        this.refocus()
        document.addEventListener('keydown', this.onDocKey, true)
    },
    beforeDestroy() {
        document.removeEventListener('keydown', this.onDocKey, true)
        clearInterval(this.ticker)
        clearTimeout(this.flashTimer)
        if (this.syncTimer) this.syncProgress()
        document.body.style.overscrollBehaviorY = this.overscrollWas || ''
        document.documentElement.style.overscrollBehaviorY = ''
    },
    methods: {
        // ── helpers ──
        say(text, type) {
            this.flash = { text, type }
            clearTimeout(this.flashTimer)
            this.flashTimer = setTimeout(() => { this.flash = { text: '', type: '' } }, type === 'err' ? 6000 : 2500)
        },
        // the scan box keeps the focus: that is where the scanner types
        refocus() {
            if (this.shortFor || this.confirmOpen) return
            this.$nextTick(() => {
                const el = this.$refs.scan
                if (!el) return
                if (document.activeElement !== el) el.focus()
                // the caret at the end, so a scan / typing goes on the end
                const n = el.value.length
                try { el.setSelectionRange(n, n) } catch (e) { /* not a text box */ }
            })
        },
        // Tapping a button must not take the focus off the scan box (the next
        // scan would go nowhere, and re-focusing pops the keyboard up again).
        keepFocus(e) {
            const box = this.$refs.scan
            if (!box || document.activeElement !== box) return
            const t = e.target
            if (t === box || (t.closest && t.closest('select, input, textarea, .el-message-box__wrapper'))) return
            e.preventDefault()
        },
        toggleKeyboard() {
            this.setKeyboard(!this.keyboard)
            this.say(this.keyboard ? this.$tp('On-screen keyboard on')
                : this.$tp('On-screen keyboard hidden — if scans stop going into the box, turn it back on'), 'ok')
        },
        // remembered on this PDA; the inputmode only takes effect on a fresh
        // focus: blur, then focus
        setKeyboard(on) {
            this.keyboard = on
            try { localStorage.setItem(KEYBOARD_KEY, on ? 'on' : 'hidden') } catch (e) { /* private mode */ }
            const el = this.$refs.scan
            if (el) el.blur()
            this.refocus()
        },
        // the line just scanned / tapped into view, below the pinned order bar.
        // A line that is now complete sinks to the bottom, so then the next
        // line still to pick is shown instead.
        showLine(key) {
            const line = this.lines.find(l => l.key === key)
            if (line && line.picked >= line.qty) {
                const next = this.sortedLines.find(l => l.picked < l.qty)
                if (!next) return
                key = next.key
            }
            this.$nextTick(() => {
                const ref = this.$refs['line-' + key]
                const el = Array.isArray(ref) ? ref[0] : ref
                if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
            })
        },
        time(d) { return d ? new Date(d).toLocaleTimeString('en-AU', { hour: '2-digit', minute: '2-digit', hour12: false }) : '' },
        dateTime(d) { return d ? new Date(d).toLocaleString('en-AU', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }) : '' },
        lineState(l) {
            // not on the order, or more than ordered: coloured like a short line
            if (l.extra || l.picked > l.qty) return 'short'
            if (l.picked >= l.qty) return 'done'
            if (l.reason) return 'short'
            return l.picked ? 'part' : ''
        },
        async loadMine() {
            try {
                const r = await getMyPicks()
                this.mine = r.picks || []
                this.unfinished = r.unfinished || []
            } catch (e) { /* the request layer said why */ }
        },
        switchLang() {
            setLanguage(this.$i18n.locale === 'zh' ? 'en' : 'zh')
            this.refocus()
        },
        logout() {
            this.$confirm(this.$tp('Log out?'), this.$tp('Log out'), { type: 'warning', customClass: 'pk-msgbox' }).then(() => {
                this.$store.dispatch('LogOut').then(() => { location.href = '/login?redirect=%2Fpick' })
            }).catch(() => {})
        },

        // ── scanning ──
        setSource(s) {
            if (this.source === s) return
            this.source = s
            try { localStorage.setItem(SOURCE_KEY, s) } catch (e) { /* private mode */ }
            // a "not found in <the other system>" message no longer applies
            clearTimeout(this.flashTimer)
            this.flash = { text: '', type: '' }
            this.refocus()
        },
        hasPhoto(l) {
            return !!(l && l.image && !l.imageBad)
        },
        // the name is always shown in full (user 2026-12-17: a cut name left
        // staff unsure what to pick); a long one gets a smaller font instead
        nameSize(name) {
            const n = (name || '').length
            return n > 110 ? 'pk-name-xl' : n > 70 ? 'pk-name-l' : ''
        },
        closeZoom() {
            this.zoomed = null
            this.refocus()
        },
        onScan() {
            // a scan while a photo is open: the photo makes way
            this.zoomed = null
            if (this.busy) { this.pendingScan = true; return }
            // the box itself: a scanner typing through the keyboard system can
            // still be mid-"composition", which v-model hasn't picked up yet
            const raw = this.$refs.scan ? this.$refs.scan.value : this.scanText
            if (!raw.trim()) { this.refocus(); return }
            if (this.screen === 'pick') {
                const code = raw.trim()
                this.scanText = ''
                if (code) this.scanItem(code)
            } else {
                // an ISO- number first: it is an InFlow order on either side of
                // the switch. Then Zoho: the prefix rules (no prefix = SO-, INV-,
                // P); InFlow: one SO- in front (inflowCode) — the server knows
                // its exact numbers
                const code = isoCode(raw) || (this.source === 'inflow' ? inflowCode(raw) : orderCode(raw))
                this.scanText = ''
                if (code) this.find(code)
            }
            // v-model may not have seen the text: empty the box itself too
            if (this.$refs.scan) this.$refs.scan.value = ''
            this.refocus()
        },
        // A PDA scanner types like a keyboard into whatever has focus. If the
        // box lost it (a button was tapped), the keys would go nowhere: catch
        // them here and put them in the box; Enter looks the code up.
        onDocKey(e) {
            const box = this.$refs.scan
            if (!box || e.target === box || this.busy || !this.allowed) return
            if (this.shortFor || this.confirmOpen) return
            if ([...document.querySelectorAll('.el-message-box__wrapper')].some(w => w.style.display !== 'none')) return
            const t = e.target
            if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return
            if (e.ctrlKey || e.altKey || e.metaKey) return
            if (e.key === 'Enter') {
                if (this.hasCode) { e.preventDefault(); this.onScan() }
                return
            }
            if (e.key && e.key.length === 1) {
                e.preventDefault()
                this.scanText += e.key
                box.focus()
            }
        },
        async find(code) {
            // InFlow: the switch says so, or the number itself does (ISO-)
            if (this.source === 'inflow' || isoCode(code)) return this.findInflow(code)
            const src = 'Zoho'
            this.loading = this.$tp('Searching {src} for {code}…', { src, code })
            this.busy = true
            try {
                const r = await findPickOrder(code, this.source)
                const c = r.candidates || []
                if (!c.length) {
                    beep(false)
                    // the page's own (translated) words, not the server's English
                    this.say(r.zohoError ? this.$tp('Zoho could not be checked: {e}', { e: r.zohoError }) : this.$tp('No {src} order found for {code}', { src, code }), 'err')
                    return
                }
                if (r.zohoError) this.say(this.$tp('Zoho could not be checked: {e}', { e: r.zohoError }), 'err')
                if (c.length === 1) { await this.choose(c[0]); return }
                beep(true)
                this.candidates = c
                this.screen = 'choose'
            } catch (e) {
                beep(false)
            } finally {
                this.busy = false
                this.refocus()
            }
        },
        // InFlow (user 2026-12-17): asked from the office InFlow server, which
        // only the office network reaches; the order is then kept on our server
        // for the pick (it can't reach the office one itself).
        // Our own server is asked first (2026-12-30): an order made in the
        // dashboard — the number on its printed pick sheet — is there with its
        // dispatch record, and its pick becomes a batch of that record. Only a
        // number we don't have goes to the office server, as before.
        async findInflow(code) {
            // an ISO- number is ours alone: the office InFlow server has none
            const ours = !!isoCode(code)
            const numbers = ours ? [code] : inflowNumbers(code)
            this.loading = this.$tp('Searching {src} for {code}…', { src: 'InFlow', code: numbers[0] })
            this.busy = true
            try {
                const own = await findPickOrder(code, 'inflow')
                const c = (own && own.candidates) || []
                if (c.length === 1) { await this.choose(c[0]); return }
                if (c.length > 1) {
                    beep(true)
                    this.candidates = c
                    this.screen = 'choose'
                    return
                }
                if (own && own.closed && own.closed.length) {
                    beep(false)
                    this.say(this.$tp('{no} is closed in Order Dispatch — it must be reopened there first', { no: own.closed[0] }), 'err')
                    return
                }
                if (ours) {
                    beep(false)
                    this.say(this.$tp('No {src} order found for {code}', { src: 'InFlow', code }), 'err')
                    return
                }
                let office = null
                for (const n of numbers) {
                    office = await getOfficeInflowOrder(n)
                    if (office) break
                }
                if (!office) {
                    beep(false)
                    this.say(this.$tp('No {src} order found for {code}', { src: 'InFlow', code: numbers[0] }), 'err')
                    return
                }
                const r = await keepInflowOrder(office)
                await this.choose(r.candidate)
            } catch (e) {
                beep(false)
                if (e && e.office === 'timeout') this.say(this.$tp('No answer from the office InFlow server — if Chrome asks to allow local network access, tap Allow'), 'err')
                else if (e && e.office) this.say(this.$tp('Can not reach the office InFlow server — the PDA must be on the office Wi-Fi'), 'err')
            } finally {
                this.busy = false
                this.refocus()
            }
        },
        // an order picked: its own unfinished pick carries on; one locked by
        // someone else or already picked shows its status first (2026-12-16)
        async choose(c) {
            const mine = c.picking && c.picking.by === this.myName
            const lockedByOther = c.picking && c.picking.locked && !mine
            const here = this.saved && this.saved.order && this.saved.order.source === c.source && String(this.saved.order.id) === String(c.id)
            if (!mine && !here && (lockedByOther || c.lastPick)) { await this.showStatus(c); return }
            await this.open(c)
        },
        async loadStatus(c) {
            const r = await getPickStatus(c.source, c.id)
            return { order: { source: c.source, id: c.id, number: c.number, customer: c.customer }, open: r.open, lastPick: r.lastPick, picks: r.picks || 0 }
        },
        async showStatus(c) {
            this.loading = this.$tp('Opening {no}…', { no: c.number })
            this.busy = true
            try {
                this.status = await this.loadStatus(c)
                this.screen = 'status'
                beep(!this.lockedByOther)
            } catch (e) {
                beep(false)
            } finally {
                this.busy = false
                this.refocus()
            }
        },
        pickAgain() {
            const st = this.status
            if (!st) return
            const go = () => this.open({ source: st.order.source, id: st.order.id, number: st.order.number, customer: st.order.customer })
            if (!st.lastPick) { go(); return }
            // the same record is picked again with its counts (2026-12-24)
            this.$confirm(this.$tp('{no} was already picked by {by} — pick it again? Its counts are filled in: scan only what changed', { no: st.order.number, by: st.lastPick.picker }), this.$tp('Pick again'), { type: 'warning', customClass: 'pk-msgbox' })
                .then(go).catch(() => {})
        },
        // opts.carryOn: tapped on an unfinished pick — carry on without asking
        async open(c, opts = {}) {
            // the unfinished pick on this device: the same order carries on;
            // another one is only dropped when the picker says so
            // another order's unfinished pick on this device: put on hold, not
            // dropped (user 2026-12-17) — kept for later or for a colleague
            let heldNote = ''
            if (this.saved && this.saved.order) {
                if (this.saved.order.source === c.source && String(this.saved.order.id) === String(c.id)) { this.resume(); return }
                heldNote = await this.holdSaved()
            }
            this.loading = this.$tp('Opening {no}…', { no: c.number })
            this.busy = true
            try {
                // the pick record starts here, on the server's clock (2026-12-16)
                let clientId = newId()
                // reopen (2026-12-24): an order already submitted is picked again on
                // its own record, not a new one
                let r = await startPick({ clientId, source: c.source, id: c.id, reopen: true })
                // someone else has it open: locked — show who, nothing is created
                if (r.locked) { await this.lockedAnswer(c, r); return }
                // a colleague's pick on hold (or idle past the lock): carry it on
                // (taken over, with its counts) or start over
                if (r.held) {
                    const take = await this.askTakeOver(r)
                    if (take === null) { this.reset(); return }
                    r = await startPick({ clientId, source: c.source, id: c.id, reopen: true, ...(take ? { takeOver: r.held._id } : { fresh: true }) })
                    if (r.locked) { await this.lockedAnswer(c, r); return }
                    if (r.held) { beep(false); this.say(this.$tp('Someone else just opened this pick — try again'), 'err'); this.reset(); return }
                }
                // the picker's own unfinished pick of this order on the server
                // (another PDA, or this one's copy was lost): carry on or start over
                let carried = null
                if (r.resumable) {
                    const carry = opts.carryOn || r.takenOver ? true : await this.askCarryOn(r)
                    if (carry === null) { this.reset(); return }
                    if (carry) {
                        carried = r.resumable
                        clientId = carried.clientId
                    } else {
                        clientId = newId()
                        r = await startPick({ clientId, source: c.source, id: c.id, fresh: true, reopen: true })
                        if (r.locked) { await this.lockedAnswer(c, r); return }
                    }
                }
                // picked again (2026-12-24): the submitted record, with its counts
                const again = r.reopened || null
                if (again) {
                    carried = again
                    clientId = again.clientId
                }
                this.again = again
                    ? { n: again.n, prevPicker: again.prevPicker, prevSubmittedAt: again.prevSubmittedAt }
                    : (carried && carried.again) || null
                this.order = r.order
                this.previous = r.previousPicks || []
                this.inProgress = r.inProgress || []
                if (r.shortReasons && r.shortReasons.length) this.reasons = r.shortReasons
                // counts saved on the server, by line (lines since removed from the order drop out)
                const done = new Map(((carried && carried.lines) || []).map(l => [l.key, l]))
                this.lines = (r.lines || []).map((l, i) => {
                    const p = done.get(l.key)
                    const picked = p ? Math.max(Number(p.picked) || 0, 0) : 0 // more than ordered is kept
                    return {
                        ...l, seq: i, picked,
                        reason: p && picked < l.qty ? p.reason || '' : '',
                        scans: (p && p.scans) || [],
                        taps: (p && p.tapped) || 0
                    }
                })
                // items not on the order that the carried pick had counted
                for (const p of ((carried && carried.lines) || []).filter(x => x.extra && x.picked > 0)) {
                    this.lines.push(this.extraLine({ key: p.key, sku: p.sku, name: p.name, location: p.location, picked: p.picked, scans: p.scans || [], taps: p.tapped || 0 }))
                }
                this.startedAt = carried ? carried.startedAt : (r.record && r.record.startedAt) || new Date().toISOString()
                this.clientId = clientId
                this.lastHit = ''
                this.screen = 'pick'
                beep(true)
                const msg = r.takenOver
                    ? this.$tp('Carried on the pick of {by} — {p} of {t} picked', { by: r.takenOver.from, p: this.pickedUnits, t: this.orderedUnits })
                    : again
                        ? this.$tp('Picking again — {p} of {t} already picked: scan only what changed', { p: this.pickedUnits, t: this.orderedUnits })
                        : carried
                        ? this.$tp('Carried on — {p} of {t} picked', { p: this.pickedUnits, t: this.orderedUnits })
                        : this.$tp('{n} lines — start scanning', { n: this.lines.length })
                this.say(heldNote ? heldNote + ' · ' + msg : msg, 'ok')
                this.save()
                // lines taken off the order since it was submitted: out of the box
                if (again && (again.removed || []).length) this.tellRemoved(again.removed)
            } catch (e) {
                beep(false)
            } finally {
                this.busy = false
                this.refocus()
            }
        },
        // lines no longer on the order since its last submit (2026-12-24): the
        // picker takes them out; an InFlow order's stock goes back in Zoho
        tellRemoved(list) {
            const h = this.$createElement
            const inflow = this.order && this.order.source === 'inflow'
            beep(false)
            this.$alert(h('div', null, [
                h('p', { style: 'margin:0 0 6px' }, this.$tp('These are no longer on the order — take them out of the box:')),
                ...list.map((x, i) => h('div', { key: i, style: 'font-weight:600;margin:3px 0' }, `${x.picked} × ${x.sku || ''} ${x.name || ''}`.trim())),
                inflow ? h('p', { style: 'margin:8px 0 0;color:#6b7280;font-size:13px' }, this.$tp('Their stock goes back in Zoho when you submit')) : null
            ]), this.$tp('Removed from the order'), { confirmButtonText: this.$tp('Got it'), customClass: 'pk-msgbox' })
                .catch(() => {})
                .then(() => this.refocus())
        },
        async lockedAnswer(c, r) {
            beep(false)
            try {
                this.status = await this.loadStatus({ ...c, number: r.order.number, customer: r.order.customer })
            } catch (e) {
                this.status = { order: r.order, open: { ...r.locked, locked: true, mine: false }, lastPick: null, picks: 0 }
            }
            this.screen = 'status'
        },
        // true = carry on, false = start over, null = closed (do neither)
        askCarryOn(r) {
            const u = r.resumable
            const t = u.totals || {}
            return this.$confirm(
                this.$tp('You have an unfinished pick of {no} from {t} with {p} of {n} picked', { no: r.order.number, t: this.dateTime(u.startedAt), p: t.picked || 0, n: t.ordered || 0 }),
                this.$tp('Unfinished pick'),
                { confirmButtonText: this.$tp('Carry on'), cancelButtonText: this.$tp('Start over'), distinguishCancelAndClose: true, type: 'warning', customClass: 'pk-msgbox' }
            ).then(() => true, action => (action === 'cancel' ? false : null))
        },
        // a colleague's unfinished pick: true = carry it on, false = start
        // over, null = closed (do neither)
        askTakeOver(r) {
            const h = r.held
            const t = h.totals || {}
            const args = { by: h.by, no: r.order.number, t: this.dateTime(h.heldAt || h.lastAt), p: t.picked || 0, n: t.ordered || 0 }
            return this.$confirm(
                h.heldAt ? this.$tp('{by} put {no} on hold at {t} with {p} of {n} picked', args) : this.$tp('{by} stopped picking {no} at {t} with {p} of {n} picked', args),
                this.$tp('Unfinished pick'),
                { confirmButtonText: this.$tp('Carry on'), cancelButtonText: this.$tp('Start over'), distinguishCancelAndClose: true, type: 'warning', customClass: 'pk-msgbox' }
            ).then(() => true, action => (action === 'cancel' ? false : null))
        },
        // another order scanned while picking: put this one on hold and open it
        askSwitchOrder(raw) {
            const no = this.order && this.order.number
            const code = isoCode(raw) || (this.source === 'inflow' ? inflowCode(raw) : orderCode(raw))
            beep(false)
            this.$confirm(this.$tp('Put {no} on hold and open {code}?', { no, code }), this.$tp('Another order'),
                { confirmButtonText: this.$tp('Put on hold'), cancelButtonText: this.$tp('Keep picking'), type: 'warning', customClass: 'pk-msgbox' })
                .then(async() => {
                    // kept as this device's unfinished pick: put on hold when the
                    // new order opens (open → holdSaved); if it isn't found, it
                    // is still there to carry on
                    this.save()
                    clearTimeout(this.syncTimer)
                    this.syncTimer = null
                    this.loadSaved()
                    this.reset()
                    await this.find(code)
                })
                .catch(() => this.refocus())
        },
        scanItem(code) {
            const k = codeKey(code)
            const kb = barcodeKey(k)
            // our SKU / the customer's code, or the maker's barcode on the box
            // (2026-12-17; exact, an EAN-13's leading 0 optional)
            let hits = this.lines.filter(l => l.codes.includes(k) || (l.barcodes || []).some(b => barcodeKey(b) === kb))
            // a label with the plain SKU on a variant line ("16269" → "16269-INCELL")
            if (!hits.length) hits = this.lines.filter(l => l.codes.some(c => c.split('-')[0] === k))
            if (!hits.length) {
                // an order number (SO-…, also InFlow's SO-261381(PO8021) / BS_111380,
                // and our own ISO-10001 from a pick sheet)
                if (/^(SO-?\d+.*|ISO-*\d+|BS[-_]?\d+|P\d+|INV-?\d+)$/.test(k)) { this.askSwitchOrder(code); return }
                // not on the order: a line of its own, ordered 0 (user 2026-12-17)
                this.addExtra(code)
                return
            }
            if (new Set(hits.map(l => l.sku)).size > 1) {
                beep(false)
                this.say(this.$tp('{code} matches {n} items — tap + on the right line', { code, n: hits.length }), 'err')
                return
            }
            // a line with some still to pick first (an SKU on two lines)
            const line = hits.find(l => l.picked < l.qty) || hits[0]
            if (line.extra) {
                // one more of an item not on the order
                line.picked += 1
                line.scans.push({ at: new Date().toISOString(), code })
                this.lastHit = line.key
                this.showLine(line.key)
                beep(false)
                this.say(this.$tp('Not on this order: {sku} · {n} scanned', { sku: line.sku, n: line.picked }), 'err')
                this.save()
                return
            }
            line.picked += 1
            line.scans.push({ at: new Date().toISOString(), code })
            if (line.picked >= line.qty) line.reason = ''
            this.lastHit = line.key
            this.showLine(line.key)
            this.sayCount(line)
            this.save()
        },
        // the count after a scan; more than ordered is allowed (user
        // 2026-12-17) but sounds and shows as a warning
        sayCount(line) {
            const where = line.location ? ' · ' + line.location : ''
            if (line.picked > line.qty) {
                beep(false)
                this.say(this.$tp('More than ordered: {sku} · {p}/{q}', { sku: line.sku, p: line.picked, q: line.qty }) + where, 'err')
            } else {
                beep(true)
                this.say(`${line.sku} · ${line.picked}/${line.qty}${where}`, 'ok')
            }
        },
        // a line for an item that is not on the order (2026-12-17): ordered 0,
        // shown like a short line; an InFlow pick deducts it in Zoho (2026-12-22)
        extraLine(x) {
            const sku = x.sku || ''
            return {
                key: x.key || 'x-' + codeKey(sku), extra: true, sku, name: x.name || '', location: x.location || '', bin: '', image: x.image || '',
                barcode: x.barcode || '', qty: 0, picked: x.picked || 0, reason: '', scans: x.scans || [], taps: x.taps || 0,
                codes: [codeKey(sku)].filter(Boolean), barcodes: x.barcodes || [], seq: this.lines.length, looking: !!x.looking
            }
        },
        // A scan on no line: added at once (the count is never lost), then
        // named from the register (exact SKU or barcode). If the register says
        // it IS an item on the order (a line loaded before its barcode was
        // known), the count moves to that line instead.
        addExtra(code) {
            const k = codeKey(code)
            const line = this.extraLine({ key: 'x-' + k, sku: code, picked: 1, scans: [{ at: new Date().toISOString(), code }], looking: true })
            this.lines.push(line)
            this.lastHit = line.key
            this.showLine(line.key)
            beep(false)
            this.say(this.$tp('Not on this order: {code} — added as a line', { code }), 'err')
            const shown = this.flash.text
            this.save()
            lookupPickCode(code).then(r => {
                line.looking = false
                const it = r && r.items && r.items[0]
                if (!it || !this.lines.includes(line)) return
                const s = codeKey(it.sku)
                const asBarcode = s !== k ? [k] : []
                const owns = this.lines.filter(l => !l.extra && l.codes.includes(s))
                const own = owns.find(l => l.picked < l.qty) || owns[0]
                const other = this.lines.find(l => l !== line && l.extra && codeKey(l.sku) === s)
                if (own) {
                    // it is on the order after all: count it there (past the quantity too)
                    this.lines.splice(this.lines.indexOf(line), 1)
                    own.barcodes = [...(own.barcodes || []), ...asBarcode]
                    own.picked += line.picked
                    own.scans.push(...line.scans)
                    if (own.picked >= own.qty) own.reason = ''
                    this.lastHit = own.key
                    this.showLine(own.key)
                    if (this.flash.text === shown) this.sayCount(own)
                } else if (other) {
                    // the same item scanned by another code (its SKU label, then the box)
                    other.picked += line.picked
                    other.scans.push(...line.scans)
                    other.barcodes = [...other.barcodes, ...asBarcode]
                    this.lines.splice(this.lines.indexOf(line), 1)
                    this.lastHit = other.key
                    this.showLine(other.key)
                } else {
                    Object.assign(line, { sku: it.sku, name: it.name, location: it.location, image: it.image || '', barcode: asBarcode.length ? code : '', codes: [s], barcodes: asBarcode })
                    if (this.flash.text === shown) this.say(this.$tp('Not on this order: {sku} · {name}', { sku: it.sku, name: it.name }), 'err')
                }
                this.save()
            }).catch(() => { line.looking = false })
        },
        step(l, d) {
            const v = l.picked + d
            if (l.extra) {
                // an item not on the order: any count; back to 0 takes the line away
                if (v <= 0) {
                    this.lines.splice(this.lines.indexOf(l), 1)
                } else {
                    l.picked = v
                    if (d > 0) l.taps += 1
                    this.lastHit = l.key
                    this.showLine(l.key)
                }
                this.save()
                this.refocus()
                return
            }
            // more than ordered is allowed (2026-12-17): shown in orange
            if (v < 0) return
            l.picked = v
            if (d > 0) l.taps += 1
            if (l.picked >= l.qty) l.reason = ''
            this.lastHit = l.key
            this.showLine(l.key)
            this.save()
            this.refocus()
        },
        pickAll(l) {
            l.taps += l.qty - l.picked
            l.picked = l.qty
            l.reason = ''
            this.lastHit = l.key
            this.showLine(l.key)
            this.save()
            this.refocus()
        },
        askShort(l) { this.shortFor = l },
        setShort(r) {
            this.shortFor.reason = r
            this.shortFor = null
            this.save()
            this.refocus()
        },

        // ── submit ──
        startSubmit() {
            if (this.openLines.length) { this.confirmOpen = true; return }
            this.submit()
        },
        async submit() {
            if (this.busy) return
            clearTimeout(this.syncTimer)
            this.syncTimer = null
            this.loading = this.$tp('Submitting…')
            this.busy = true
            try {
                const r = await submitPick({
                    clientId: this.clientId,
                    source: this.order.source,
                    id: this.order.id,
                    startedAt: this.startedAt,
                    lines: this.linePayload()
                })
                this.done = r.record
                this.confirmOpen = false
                this.clearSaved()
                this.screen = 'done'
                beep(true)
                this.loadMine()
            } catch (e) {
                beep(false)
                const data = e && e.response && e.response.data
                if (data && data.taken) {
                    // released / taken over on the server: this copy is dead
                    this.confirmOpen = false
                    this.clearSaved()
                    this.reset()
                    this.say(this.$tp('This pick was released or taken over — it can not be submitted'), 'err')
                }
            } finally {
                this.busy = false
            }
        },
        // Exit = on hold (2026-12-17): the counts are kept and the order is
        // unlocked, so the picker or a colleague can carry it on, on any PDA
        exitPick() {
            this.$confirm(this.$tp('Put this pick on hold? Its counts are kept — you or a colleague can carry it on later, on any PDA'), this.$tp('Exit'),
                { confirmButtonText: this.$tp('Put on hold'), cancelButtonText: this.$tp('Keep picking'), type: 'warning', customClass: 'pk-msgbox' })
                .then(async() => {
                    const no = this.order && this.order.number
                    await this.putOnHold(this.clientId, this.lines)
                    this.clearSaved()
                    this.reset()
                    this.say(this.$tp('{no} is on hold', { no }), 'ok')
                }).catch(() => {})
        },
        // the last counts saved + on hold; quiet — a failed call leaves the pick
        // unfinished (it still frees itself after the lock time)
        async putOnHold(clientId, lines) {
            clearTimeout(this.syncTimer)
            this.syncTimer = null
            if (!clientId) return
            // a progress save still on its way would undo the hold
            await Promise.resolve(this.syncing).catch(() => {})
            await holdPick({ clientId, lines: linePayloadOf(lines) }).catch(() => {})
        },
        // this device's unfinished pick (another order is being opened): on hold
        async holdSaved() {
            const s = this.saved
            if (!s || !s.order) return ''
            await this.putOnHold(s.clientId, s.lines)
            this.clearSaved()
            const note = this.$tp('{no} is on hold', { no: s.order.number })
            this.say(note, 'ok')
            return note
        },
        discardUnfinished(u) {
            const text = u.reopen
                ? this.$tp('Drop the changes to {no}? It goes back to the pick submitted at {t}', { no: u.orderNumber, t: this.dateTime(u.reopen.prevSubmittedAt) })
                : this.$tp('Discard the unfinished pick of {no}?', { no: u.orderNumber })
            this.$confirm(text, this.$tp('Discard'), { type: 'warning', customClass: 'pk-msgbox' })
                .then(async() => {
                    await discardPick(u.clientId).catch(() => {})
                    this.loadMine()
                }).catch(() => {})
        },
        reset() {
            this.screen = 'find'
            this.zoomed = null
            this.order = null
            this.lines = []
            this.candidates = []
            this.status = null
            this.startedAt = null
            this.again = null
            this.done = null
            this.refocus()
            // the unfinished list may have changed (a pick exited, discarded or started over)
            if (this.allowed) this.loadMine()
        },

        // ── an unfinished pick survives a reload (this device only) ──
        save() {
            try {
                localStorage.setItem(this.storeKey, JSON.stringify({
                    order: this.order, lines: this.lines, previous: this.previous, startedAt: this.startedAt, clientId: this.clientId, again: this.again, savedAt: Date.now()
                }))
            } catch (e) { /* storage off */ }
            // the pick record follows a couple of seconds behind the scans
            clearTimeout(this.syncTimer)
            this.syncTimer = setTimeout(() => this.syncProgress(), 2500)
        },
        linePayload() {
            return linePayloadOf(this.lines)
        },
        // quiet: a failed progress save changes nothing for the picker
        syncProgress() {
            clearTimeout(this.syncTimer)
            this.syncTimer = null
            if (!this.order || !this.clientId || this.screen !== 'pick') return
            this.syncing = sendPickProgress({ clientId: this.clientId, lines: this.linePayload() })
                .then(r => {
                    if (r && (r.ignored === 'discarded' || r.ignored === 'taken') && this.screen === 'pick') {
                        beep(false)
                        this.say(this.$tp('This pick was released or taken over — it can not be submitted'), 'err')
                    }
                })
                .catch(() => {})
        },
        loadSaved() {
            try {
                const s = JSON.parse(localStorage.getItem(this.storeKey) || 'null')
                // a day-old pick isn't worth carrying on
                this.saved = s && s.order && Date.now() - (s.savedAt || 0) < 24 * 3600 * 1000 ? s : null
            } catch (e) { this.saved = null }
        },
        clearSaved() {
            try { localStorage.removeItem(this.storeKey) } catch (e) { /* storage off */ }
            this.saved = null
        },
        // the picker dropped the unfinished pick: its record says so too
        dropSaved() {
            const id = this.saved && this.saved.clientId
            if (id) {
                discardPick(id).catch(() => {})
                this.unfinished = this.unfinished.filter(u => u.clientId !== id)
            }
            this.clearSaved()
        },
        resume() {
            const s = this.saved
            if (!s) return
            this.order = s.order
            this.lines = s.lines
            this.previous = s.previous || []
            this.inProgress = []
            this.startedAt = s.startedAt
            this.again = s.again || null
            this.clientId = s.clientId || newId()
            this.screen = 'pick'
            this.refocus()
        },
        discardSaved() {
            const s = this.saved
            const text = s.again
                ? this.$tp('Drop the changes to {no}? It goes back to the pick submitted at {t}', { no: s.order.number, t: this.dateTime(s.again.prevSubmittedAt) })
                : this.$tp('Discard the unfinished pick of {no}?', { no: s.order.number })
            this.$confirm(text, this.$tp('Discard'), { type: 'warning', customClass: 'pk-msgbox' })
                .then(() => this.dropSaved()).catch(() => {})
        }
    }
}
</script>

<style lang="scss" scoped>
$blue: #1f5fbf;
.pk {
    position: fixed; top: 0; right: 0; bottom: 0; left: 0; display: flex; flex-direction: column;
    background: #f3f5f9; color: #1f2937; font-size: 15px;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, "PingFang SC", "Microsoft YaHei", sans-serif;
    /* PDA (2026-12-16): no double-tap zoom / tap delay, no grey tap flash,
       no text selected by a long press on a button */
    touch-action: manipulation; -webkit-tap-highlight-color: transparent;
}
.pk button { -webkit-user-select: none; user-select: none; touch-action: manipulation; }
.pk-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 6px 10px; background: $blue; color: #fff; flex: none; }
.pk-title { font-weight: 700; font-size: 16px; white-space: nowrap; }
.pk-timer { margin-left: 8px; font-weight: 500; font-size: 13px; opacity: .85; }
.pk-user { font-size: 13px; display: flex; gap: 8px; align-items: center; min-width: 0; }
.pk-username { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pk-out {
    flex: none; height: 34px; padding: 0 10px; border-radius: 6px; border: 0; background: rgba(255, 255, 255, .16);
    color: #fff; font-size: 14px; cursor: pointer;
}
.pk-lang {
    flex: none; min-width: 44px; height: 34px; padding: 0 8px; border-radius: 6px; border: 1px solid rgba(255, 255, 255, .7);
    background: transparent; color: #fff; font-size: 14px; font-weight: 600; cursor: pointer;
}
.pk-link { background: none; border: 0; color: $blue; text-decoration: underline; font-size: 14px; padding: 8px 4px; cursor: pointer; }
.pk-scan { display: flex; gap: 6px; padding: 8px 10px; background: #fff; border-bottom: 1px solid #e5e7eb; flex: none; }
/* Zoho / InFlow switch: one white block with the scan box under it */
.pk-source { display: flex; gap: 6px; padding: 8px 10px 0; background: #fff; flex: none; }
.pk-source-btn {
    flex: 1; height: 40px; border-radius: 8px; border: 1px solid #d1d5db; background: #fff;
    color: #4b5563; font-size: 16px; font-weight: 700;
}
.pk-source-btn.zoho.on { background: #075985; border-color: #075985; color: #fff; }
.pk-source-btn.inflow.on { background: #f1be52; border-color: #f1be52; color: #3d2b00; }
.pk-field {
    flex: 1; min-width: 0; display: flex; align-items: center; height: 48px; border: 2px solid $blue; border-radius: 8px;
    padding: 0 10px; background: #fff; cursor: text;
}
.pk-scan input {
    flex: 1; min-width: 0; height: 100%; border: 0; padding: 0; background: transparent;
    font-size: 18px; font-weight: 600; outline: none; text-transform: uppercase;
}
.pk-prefix { flex: none; font-size: 18px; font-weight: 600; color: #6b7280; margin-right: 1px; user-select: none; }
.pk-scan input::placeholder { text-transform: none; font-weight: 400; font-size: 16px; color: #9ca3af; }
.pk-kb, .pk-go { flex: none; height: 48px; border-radius: 8px; border: 1px solid #d1d5db; background: #fff; font-size: 16px; }
.pk-kb { width: 48px; font-size: 18px; }
.pk-kb.on { background: #e8f0fc; border-color: $blue; color: $blue; }
.pk-go { padding: 0 14px; background: $blue; color: #fff; border-color: $blue; font-weight: 600; }
.pk-go.dim { opacity: .5; }
.pk-flash { padding: 8px 12px; font-weight: 600; font-size: 16px; flex: none; }
/* loading banner: words + a running bar along its bottom edge */
.pk-loading {
    position: relative; overflow: hidden; display: flex; align-items: center; gap: 8px; flex: none;
    padding: 10px 12px; background: #e8f0fc; color: $blue; font-weight: 600; font-size: 16px;
}
.pk-loading i { font-size: 18px; }
.pk-loading-bar { position: absolute; left: -40%; bottom: 0; width: 40%; height: 3px; background: $blue; animation: pk-run 1.1s ease-in-out infinite; }
@keyframes pk-run { from { left: -40%; } to { left: 100%; } }
/* the page under a running lookup: dimmed (after a beat, so a quick answer
   doesn't flicker) and not tappable */
.pk-body { transition: opacity .15s; }
.pk-busy .pk-body { opacity: .45; pointer-events: none; transition: opacity .2s .15s; }
.pk-go { min-width: 64px; }
.pk-flash.ok { background: #dcfce7; color: #166534; }
.pk-flash.err { background: #fee2e2; color: #b91c1c; }
.pk-body { flex: 1; overflow-y: auto; padding: 10px; -webkit-overflow-scrolling: touch; overscroll-behavior: contain; }
.pk-ellipsis { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pk-center { text-align: center; padding-top: 12vh; }
.pk-big-ok { font-size: 64px; color: #16a34a; }
.pk-section { font-size: 12px; text-transform: uppercase; color: #6b7280; margin: 6px 2px 8px; letter-spacing: .03em; }
.pk-muted { color: #6b7280; font-size: 13px; }
.pk-ok { color: #15803d; font-weight: 600; }
.pk-warn { color: #b45309; font-weight: 600; font-size: 13px; }
.pk-zoho { margin: 4px 16px 14px; font-size: 14px; }
.pk-zoho-err { color: #b91c1c; font-weight: 700; }
.pk-row { display: flex; justify-content: space-between; gap: 8px; background: #fff; border-radius: 10px; padding: 10px 12px; margin-bottom: 8px; }
.pk-right { text-align: right; font-size: 13px; }
.pk-src { font-size: 11px; border-radius: 4px; padding: 1px 6px; margin-left: 4px; background: #eef2f7; color: #374151; font-weight: 600; }
.pk-src.zoho { background: #e0f2fe; color: #075985; }
.pk-src.inflow { background: #fcefd2; color: #7a5200; }
.pk-resume { background: #fff7ed; border: 1px solid #fed7aa; color: #9a3412; border-radius: 10px; padding: 12px; margin-bottom: 12px; font-weight: 600; display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.pk-cand { display: block; width: 100%; text-align: left; background: #fff; border: 1px solid #e5e7eb; border-radius: 10px; padding: 12px; margin-bottom: 8px; font-size: 15px; }
/* pinned to the top of the list while it scrolls (.pk-body's 10px padding) */
.pk-order {
    position: sticky; top: -10px; z-index: 2; margin: -10px -10px 10px; padding: 8px 12px 6px;
    background: #fff; border-bottom: 1px solid #e5e7eb; box-shadow: 0 2px 6px rgba(0, 0, 0, .06);
}
.pk-order-top { display: flex; align-items: center; gap: 4px; font-size: 17px; }
.pk-progress { height: 8px; background: #e5e7eb; border-radius: 4px; margin: 6px 0 4px; overflow: hidden; }
.pk-progress span { display: block; height: 100%; background: #16a34a; transition: width .2s; }
.pk-count { margin-left: auto; font-size: 17px; font-weight: 700; white-space: nowrap; }
.pk-count .pk-warn { font-size: 14px; }
.pk-prev { margin: 0 2px 8px; }
/* scrolled to below the pinned order bar */
.pk-line { background: #fff; border: 2px solid transparent; border-radius: 10px; padding: 10px 12px; margin-bottom: 8px; scroll-margin-top: 90px; scroll-margin-bottom: 10px; }
.pk-line.part { border-color: #fbbf24; }
.pk-line.done { background: #f0fdf4; border-color: #86efac; opacity: .8; }
.pk-line.short { border-color: #fdba74; background: #fff7ed; }
.pk-line.hit { box-shadow: 0 0 0 3px rgba(31, 95, 191, .35); }
.pk-line-top { display: flex; justify-content: space-between; align-items: center; }
.pk-bin { font-size: 20px; font-weight: 800; letter-spacing: .02em; color: $blue; }
.pk-qty { font-size: 22px; white-space: nowrap; }
/* photo + name / SKU */
.pk-item { display: flex; gap: 10px; align-items: center; margin-top: 4px; min-width: 0; }
.pk-item-text { flex: 1; min-width: 0; }
.pk-item .pk-name { margin-top: 0; }
.pk-thumb {
    flex: none; width: 48px; height: 48px; padding: 0; border: 1px solid #e5e7eb; border-radius: 8px;
    background: #fff; overflow: hidden; display: flex; align-items: center; justify-content: center;
}
.pk-thumb img { width: 100%; height: 100%; object-fit: contain; }
.pk-thumb i { font-size: 20px; color: #cbd5e1; }
.pk-thumb:disabled { background: #f8fafc; }
.pk-zoom { align-items: center; justify-content: center; padding: 16px; }
.pk-zoom-box { background: #fff; border-radius: 14px; padding: 12px; width: 100%; max-width: 520px; }
.pk-zoom-box img { display: block; width: 100%; max-height: 62vh; object-fit: contain; }
.pk-zoom-text { margin-top: 10px; line-height: 1.4; }
.pk-zoom-text b { color: $blue; font-size: 17px; }
/* the full name, never cut (2026-12-17); long names in a smaller font */
.pk-name { margin-top: 4px; line-height: 1.35; overflow-wrap: anywhere; }
.pk-name.pk-name-l { font-size: 13.5px; line-height: 1.3; }
.pk-name.pk-name-xl { font-size: 12.5px; line-height: 1.25; }
.pk-sku { font-family: Menlo, Consolas, monospace; font-size: 13px; color: #4b5563; margin-top: 2px; }
.pk-reason { color: #b45309; font-size: 13px; font-weight: 600; margin-top: 4px; }
.pk-actions { display: flex; gap: 8px; margin-top: 8px; }
/* finger-sized (gloves): 48px */
.pk-step { width: 56px; height: 48px; font-size: 24px; border-radius: 8px; border: 1px solid #d1d5db; background: #fff; }
.pk-small { height: 48px; padding: 0 14px; border-radius: 8px; border: 1px solid #d1d5db; background: #fff; font-size: 15px; }
.pk-short-btn { margin-left: auto; color: #b45309; border-color: #fdba74; }
.pk-step:disabled, .pk-small:disabled { opacity: .35; }
.pk-foot { display: flex; gap: 8px; padding: 8px 10px calc(8px + env(safe-area-inset-bottom)); background: #fff; border-top: 1px solid #e5e7eb; flex: none; }
.pk-foot .pk-btn { flex: 1; margin: 0; }
.pk-foot .pk-primary { flex: 2; }
.pk-btn { display: block; width: 100%; height: 52px; border-radius: 10px; border: 1px solid #d1d5db; background: #fff; font-size: 16px; font-weight: 600; margin-top: 10px; }
.pk-primary { background: $blue; border-color: $blue; color: #fff; }
.pk-btn:disabled { opacity: .5; }
.pk-modal { position: fixed; top: 0; right: 0; bottom: 0; left: 0; background: rgba(0, 0, 0, .45); display: flex; align-items: flex-end; z-index: 10; }
.pk-sheet { background: #fff; width: 100%; max-height: 85vh; overflow-y: auto; border-radius: 14px 14px 0 0; padding: 14px; }
.pk-sheet h4 { margin: 0 0 4px; font-size: 17px; }
.pk-reason-btn { display: block; width: 100%; height: 50px; margin-top: 8px; border-radius: 10px; border: 1px solid #d1d5db; background: #fff; font-size: 16px; }
.pk-reason-btn.on { border-color: #b45309; background: #fff7ed; color: #9a3412; font-weight: 700; }
.pk-open { padding: 8px 0; border-bottom: 1px solid #f0f2f5; }
.pk-select { width: 100%; height: 46px; margin-top: 6px; font-size: 16px; border-radius: 8px; border: 1px solid #d1d5db; padding: 0 8px; background: #fff; }
.pk-sheet-foot { display: flex; gap: 8px; }
.pk-sheet-foot .pk-btn { flex: 1; }
.pk-unfinished { border-color: #fed7aa; background: #fff7ed; }
/* status screen */
.pk-st-order { background: #fff; border-radius: 10px; padding: 10px 12px; margin-bottom: 10px; font-size: 17px; }
.pk-lock { background: #fef2f2; border: 2px solid #fca5a5; color: #7f1d1d; border-radius: 10px; padding: 12px; margin-bottom: 10px; line-height: 1.5; }
.pk-lock-title { font-size: 17px; font-weight: 700; color: #b91c1c; margin-bottom: 4px; }
.pk-st-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; margin: 4px 2px 6px; }
.pk-tag { flex: none; font-size: 13px; font-weight: 700; border-radius: 6px; padding: 3px 8px; }
.pk-tag.ok { background: #dcfce7; color: #166534; }
.pk-tag.warn { background: #ffedd5; color: #9a3412; }
.pk-count-line { font-weight: 600; margin: 0 2px 8px; }
.pk-st-line { background: #fff; border-radius: 10px; padding: 8px 12px; margin-bottom: 6px; border: 2px solid transparent; }
.pk-st-line.short { border-color: #fdba74; background: #fff7ed; }
.pk-bin-sm { font-size: 16px; }
.pk-qty-sm { font-size: 17px; white-space: nowrap; }
.pk-st-foot { display: flex; gap: 8px; margin-top: 4px; }
.pk-st-foot .pk-btn { flex: 1; }
.pk-cand-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.pk-carry { margin-top: 4px; color: #9a3412; font-weight: 600; font-size: 13px; display: flex; justify-content: space-between; align-items: center; }
.pk-link-inline { padding: 4px 0 4px 12px; font-weight: 400; color: #6b7280; }
.pk-again { margin: 6px 0 0; padding: 6px 8px; border-radius: 6px; background: #e0f2fe; color: #075985; font-size: 13px; font-weight: 600; }
.pk-changes { margin: 2px 0 10px; }
.pk-changes .pk-muted { margin: 0 0 4px; }
.pk-change { font-size: 14px; margin: 2px 0; }
.pk-held { font-size: 11px; border-radius: 4px; padding: 1px 6px; margin-left: 4px; background: #e2e8f0; color: #334155; font-weight: 700; }
.pk-hold { background: #fffbeb; border: 2px solid #fcd34d; color: #78350f; border-radius: 10px; padding: 12px; margin-bottom: 10px; line-height: 1.5; }
.pk-hold-title { font-size: 17px; font-weight: 700; color: #92400e; margin-bottom: 4px; }
.pk-sheet { padding-bottom: calc(14px + env(safe-area-inset-bottom)); }
/* desktop side panel + lines box: on a PDA neither box is drawn, so the
   order bar stays pinned and the lines run as before */
.pk-side, .pk-lines { display: contents; }
.pk-side-actions { display: none; }

/* ── wider screens (2026-12-17) ───────────────────────────────────────
   tablets (≥ 768px): the PDA layout in a centred column, sheets become
   dialogs. Desktops (≥ 1100px): the pick screen gets a side panel (order,
   progress, Submit / Exit) and one compact row per line. */
$narrow: 760px;
$wide: 1240px;
@media (min-width: 768px) {
    .pk-head { padding: 8px max(16px, calc((100% - #{$wide}) / 2)); }
    .pk-scan, .pk-source, .pk-flash, .pk-loading, .pk-foot {
        padding-left: max(16px, calc((100% - #{$narrow}) / 2)); padding-right: max(16px, calc((100% - #{$narrow}) / 2));
    }
    .pk-scan { padding-top: 12px; padding-bottom: 12px; }
    .pk-source { padding-top: 12px; }
    .pk-scan.pk-under-source { padding-top: 8px; }
    .pk-body { padding: 14px max(16px, calc((100% - #{$narrow}) / 2)); }
    .pk-order { top: -14px; margin: -14px 0 12px; border: 1px solid #e5e7eb; border-top: 0; border-radius: 0 0 10px 10px; }
    .pk-modal { align-items: center; justify-content: center; }
    .pk-sheet { width: 460px; max-width: calc(100vw - 32px); border-radius: 14px; padding: 18px; }
    .pk button, .pk-cand, .pk-resume { cursor: pointer; }
}
@media (min-width: 768px) and (hover: hover) {
    .pk-cand:hover, .pk-row:hover { border-color: #c7d2fe; box-shadow: 0 1px 4px rgba(31, 95, 191, .12); }
    .pk-step:not(:disabled):hover, .pk-small:not(:disabled):hover, .pk-kb:hover, .pk-source-btn:not(.on):hover { background: #f3f6fb; }
    .pk-short-btn:not(:disabled):hover { background: #fff7ed; }
    .pk-btn:not(:disabled):not(.pk-primary):hover { background: #f3f6fb; }
    .pk-primary:not(:disabled):hover, .pk-go:hover { filter: brightness(1.08); }
}
@media (min-width: 1100px) {
    .pk-scan.pk-wide, .pk-flash.pk-wide, .pk-loading.pk-wide {
        padding-left: max(20px, calc((100% - #{$wide}) / 2)); padding-right: max(20px, calc((100% - #{$wide}) / 2));
    }
    /* side panel | lines */
    .pk-picking {
        display: flex; align-items: flex-start; gap: 20px;
        padding: 16px max(20px, calc((100% - #{$wide}) / 2));
    }
    .pk-side { display: block; flex: none; width: 300px; position: sticky; top: 0; }
    .pk-lines { display: block; flex: 1; min-width: 0; }
    .pk-foot { display: none; }
    .pk-order {
        position: static; margin: 0 0 12px; padding: 16px; border: 1px solid #e5e7eb; border-radius: 12px; box-shadow: none;
    }
    .pk-order-top { flex-wrap: wrap; font-size: 20px; row-gap: 6px; }
    .pk-count { flex-basis: 100%; margin-left: 0; font-size: 30px; }
    .pk-count .pk-warn { font-size: 16px; }
    .pk-progress { height: 10px; margin: 10px 0 8px; }
    .pk-order .pk-ellipsis { white-space: normal; }
    .pk-prev { margin: 0 0 10px; padding: 8px 10px; background: #fffbeb; border: 1px solid #fde68a; border-radius: 8px; }
    .pk-side-actions { display: flex; flex-direction: column; gap: 8px; }
    .pk-side-actions .pk-btn { margin: 0; }
    /* one row per line: bin | item, SKU, reason | picked / qty | buttons */
    .pk-line {
        display: grid; grid-template-columns: 130px minmax(0, 1fr) 76px auto;
        grid-template-areas: "bin item qty act" "bin reason qty act";
        align-items: center; column-gap: 16px; padding: 10px 14px; margin-bottom: 6px; scroll-margin-top: 10px;
    }
    /* .pk-line only: the status screen's lines share these class names */
    .pk-line .pk-line-top { display: contents; }
    .pk-line .pk-bin { grid-area: bin; font-size: 18px; overflow-wrap: anywhere; }
    .pk-line .pk-qty { grid-area: qty; text-align: right; font-size: 20px; }
    .pk-line .pk-item { grid-area: item; margin-top: 0; }
    .pk-line .pk-thumb { width: 40px; height: 40px; }
    .pk-line .pk-reason { grid-area: reason; margin-top: 2px; }
    .pk-line .pk-actions { grid-area: act; margin-top: 0; gap: 6px; }
    .pk-step { width: 44px; height: 40px; font-size: 20px; }
    .pk-small { height: 40px; padding: 0 12px; font-size: 14px; }
    .pk-short-btn { margin-left: 0; }
}
/* a desktop has no on-screen keyboard to hide */
@media (min-width: 1100px) and (pointer: fine) {
    .pk-kb { display: none; }
}

/* small PDA screens (≤ 360px wide) */
@media (max-width: 360px) {
    .pk-title { font-size: 15px; }
    .pk-user { gap: 6px; }
    .pk-username { max-width: 70px; }
    .pk-go { padding: 0 10px; }
    .pk-step { width: 50px; }
    .pk-small { padding: 0 10px; }
}
</style>

<style lang="scss">
/* the pick page's confirm boxes (appended to <body>): fit a PDA screen */
.el-message-box.pk-msgbox { width: calc(100vw - 32px); max-width: 420px; }
.el-message-box.pk-msgbox .el-message-box__message { font-size: 15px; }
.el-message-box.pk-msgbox .el-button { padding: 12px 18px; font-size: 15px; }
</style>
