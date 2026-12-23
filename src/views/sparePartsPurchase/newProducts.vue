<template>
    <!--
        iMobile Listing (/listing/new-products). Laid out like the Listing
        Widget since 2026-12-23 (user: "use the style of the listing widget …
        with the ability to Add model and product as the old listing page"):
        All brands › a brand's series chips and model tiles › a model's part
        cards with classification chips; a search box for parts, SKUs and
        models. Where you are is in the address (?brand=&series=&model=), so
        Back and a reload keep it.
        Since 2026-12-23 (user: "show all available brand, models like the
        listing widget, remove the missing warning … add a add product button
        as well when is not under a specific model") the brands and models are
        the register's — every Device Brand › Series › Compatible Model its
        parts carry (GET /new-products/catalog) — with this page's own models
        (Add model) attached by name. Nothing is flagged as missing; Add
        product makes any product, under a model or not (then the brand, the
        models and the store category are picked in the dialog).
        Add product sits in the head on every level (on a model it is that
        model's); the model header has no Edit model / Hide (user 2026-12-23).
        Side groups (user 2026-12-23): the 9000X-N SKUs, Sub Classification
        "阿姨", are never under a model — All brands has an "阿姨" tile
        (?group=ayi) that lists them like a model's parts.
        Rename (user 2026-12-23): beside a model's title — the new name goes
        on every part listing it in Zoho (the Compatible Model), a job on the
        server, its progress shown here.
    -->
    <div class="spn-page">
        <div class="lw-card">
            <!-- the title, the search, the page's own buttons -->
            <div class="lw-head">
                <h2 class="lw-title">{{ $tt('Listing') }}</h2>
                <div :class="['lw-search', { has: q }]">
                    <i class="el-icon-search lw-search-ico" />
                    <input ref="search" v-model="q" type="search" autocomplete="off" :placeholder="$tp('Search part, SKU or model')"
                        :aria-label="$tp('Search part, SKU or model')" @input="onSearchInput" @keydown.esc="clearSearch">
                    <button v-if="q" type="button" class="lw-search-clear" :title="$tp('Clear')" @click="clearSearch"><i class="el-icon-close" /></button>
                </div>
                <!-- every open draft (not in Zoho yet) -->
                <el-popover v-if="canCreate && drafts.length" v-model="draftsOpen" placement="bottom-end" width="460" trigger="click" popper-class="spn-drafts-pop">
                    <div class="spn-dl-title">{{ $tp('Drafts') }} <span class="spn-dim">— {{ $tp('not in Zoho until submitted') }}</span></div>
                    <div class="spn-dl">
                        <div v-for="d in drafts" :key="d._id" class="spn-dl-row" @click="draftsOpen = false; openDraft(d)">
                            <div class="spn-dl-thumb"><img v-if="d.thumb" :src="d.thumb" alt=""><i v-else class="el-icon-picture-outline" /></div>
                            <div class="spn-dl-main">
                                <div class="spn-dl-name">{{ d.name || $tp('(no name yet)') }}</div>
                                <div class="spn-dim">{{ draftModelName(d) }} · {{ partLabel(d) }} · {{ draftWhen(d) }}</div>
                            </div>
                            <el-button type="text" size="mini" icon="el-icon-delete" class="spn-dl-del" :title="$tp('Delete draft')" @click.stop="deleteDraft(d)" />
                        </div>
                    </div>
                    <el-button slot="reference" size="small" icon="el-icon-edit-outline">{{ $tp('Drafts') }} <b class="spn-dl-n">{{ drafts.length }}</b></el-button>
                </el-popover>
                <!-- any product: on a model for that model, elsewhere the brand (and series) you are in, models picked in the dialog -->
                <el-button v-if="canCreate" type="primary" plain size="small" icon="el-icon-plus"
                    :title="catModel ? $tp('Create any other product for this model in Zoho') : $tp('Create a product in Zoho for any brand and models')"
                    @click="createFor()">{{ $tp('Add product') }}</el-button>
                <el-button v-if="canCreate" type="primary" size="small" icon="el-icon-plus" @click="openModel()">{{ $tp('Add model') }}</el-button>
                <el-button size="small" icon="el-icon-refresh" :loading="loading || itemsLoading" :title="$tp('Refresh')" @click="refresh" />
            </div>

            <!-- where you are -->
            <nav class="lw-crumbs" :aria-label="$tp('Where you are')">
                <template v-for="(c, i) in crumbs">
                    <span v-if="i" :key="'s' + i" class="lw-sep">›</span>
                    <span v-if="i === crumbs.length - 1" :key="'c' + i" class="lw-here">{{ c.label }}</span>
                    <button v-else :key="'c' + i" type="button" @click="go(c.to)">{{ c.label }}</button>
                </template>
            </nav>

            <div v-loading="loading && !catalog.length" class="lw-body">
                <!-- ── the search: models on the page, parts from the register ── -->
                <template v-if="searching">
                    <div v-if="searchModels.length || (!searchLoading && !searchItems.length)" class="lw-section">{{ $tp('Models') }} <span class="lw-count">{{ searchModels.length }}</span></div>
                    <div v-if="searchModels.length" class="lw-grid lw-models">
                        <button v-for="m in searchModels.slice(0, 12)" :key="m.id" type="button" class="lw-model" @click="openRow(m)">
                            <span class="lw-model-brand">{{ m.brand }} · {{ seriesLabel(m.series) }}</span>
                            <span class="n">{{ m.name }}</span>
                            <span v-if="m.codes" class="c">{{ m.codes }}</span>
                            <span class="lw-model-foot"><span class="lw-dim">{{ $tp('{n} part(s)', { n: m.parts }) }}</span></span>
                        </button>
                    </div>
                    <div v-else-if="!searchLoading && !searchItems.length" class="lw-msg is-small">{{ $tp('No models found') }}</div>

                    <div class="lw-section">{{ $tp('Parts') }} <span class="lw-count">{{ searchLoading ? '' : searchItems.length + (searchMore ? '+' : '') }}</span></div>
                    <div v-loading="searchLoading" class="lw-grid lw-cards">
                        <div v-for="it in searchItems" :key="it.itemId" :class="['lw-pcard', { 'is-click': canCreate, 'is-archived': it.archived }]"
                            :tabindex="canCreate ? 0 : -1" @click="canCreate && openEdit(it)" @keydown.enter="canCreate && openEdit(it)">
                            <div class="lw-pic">
                                <img v-if="it.imageUrl" v-zoho-img="it.itemId" :src="it.imageUrl" alt="" loading="lazy">
                                <i v-else class="el-icon-picture-outline" />
                            </div>
                            <div class="lw-info">
                                <div class="lw-name">{{ it.name }}</div>
                                <!-- its models on the page: a click opens one -->
                                <div v-if="it.group && groupNamed(it.group)" class="lw-fitlinks">
                                    <button type="button" @click.stop="go({ group: it.group })">{{ groupNamed(it.group).name }}</button>
                                </div>
                                <div v-else-if="modelsOfItem(it).length" class="lw-fitlinks">
                                    <button v-for="m in modelsOfItem(it).slice(0, 3)" :key="m.id" type="button" @click.stop="openRow(m)">{{ m.name }}</button>
                                    <span v-if="modelsOfItem(it).length > 3" class="lw-dim">+{{ modelsOfItem(it).length - 3 }}</span>
                                </div>
                                <div class="lw-meta">
                                    <a class="lw-sku" :href="zohoLink(it.itemId)" target="_blank" rel="noopener" :title="$tp('Open in Zoho')" @click.stop>{{ $tp('SKU {sku}', { sku: it.sku || '—' }) }}</a>
                                    <span v-if="it.quality" class="lw-tag">{{ it.quality }}</span>
                                    <span v-if="it.archived" class="lw-tag is-arch">{{ $tp('archived') }}</span>
                                    <span v-if="canCreate" class="lw-view">{{ $tp('Edit') }} ›</span>
                                </div>
                            </div>
                        </div>
                    </div>
                    <div v-if="!searchLoading && !searchItems.length" class="lw-msg is-small">{{ searchQ.length < 2 ? $tp('Type at least 2 letters') : $tp('No parts found') }}</div>
                    <div v-if="searchMore" class="lw-msg is-small">{{ $tp('Showing the first {n} — type more to narrow it down', { n: searchItems.length }) }}</div>
                </template>

                <!-- ── all brands ── -->
                <template v-else-if="!sel.brand && !sel.group">
                    <div class="lw-summary">
                        <span>{{ $tp('{n} model(s)', { n: catalogCounts.models }) }}</span><span class="lw-dot">·</span>
                        <span>{{ $tp('{n} part(s)', { n: catalogCounts.parts }) }}</span>
                    </div>
                    <div class="lw-grid lw-tiles">
                        <button v-for="b in catalog" :key="b.name" type="button" class="lw-tile" @click="go({ brand: b.name })">
                            <brand-icon :brand="b.name" :label="b.name" :size="22" class="lw-tile-icon" />
                            <span class="n">{{ b.name }}</span>
                            <span class="c">{{ $tp('{n} model(s)', { n: b.models }) }} · {{ $tp('{n} part(s)', { n: b.parts }) }}</span>
                        </button>
                        <!-- items shown on their own, never under a model (阿姨) -->
                        <button v-for="g in sideGroups" :key="'g:' + g.key" type="button" class="lw-tile lw-tile-group" @click="go({ group: g.key })">
                            <span class="lw-tile-icon lw-group-icon"><i class="el-icon-folder-opened" /></span>
                            <span class="n">{{ g.name }}</span>
                            <span class="c">{{ $tp('{n} part(s)', { n: g.parts }) }}</span>
                        </button>
                    </div>
                    <div v-if="!loading && !catalog.length" class="lw-msg">{{ $tp('No models here') }}</div>
                </template>

                <!-- ── a brand: its series, their models ── -->
                <template v-else-if="sel.type !== 'model' && sel.type !== 'group'">
                    <div class="lw-chips lw-scroll">
                        <button type="button" class="lw-chip" :aria-pressed="String(!sel.series)" @click="go({ brand: sel.brand })">
                            {{ $tp('All') }}<span class="k">{{ brandNode ? brandNode.models : 0 }}</span></button>
                        <button v-for="x in seriesTiles" :key="x.name" type="button" class="lw-chip" :aria-pressed="String(sel.series === x.name)" @click="go({ brand: sel.brand, series: x.name })">
                            {{ seriesLabel(x.name) }}<span class="k">{{ x.models.length }}</span></button>
                    </div>
                    <div class="lw-bar">
                        <input v-model="modelFilter" class="lw-filter" type="search" :placeholder="$tp('Filter {n} models', { n: nodeModels.length })">
                    </div>
                    <div v-if="shownModels.length" class="lw-grid lw-models">
                        <button v-for="m in shownModels" :key="m.id" type="button" class="lw-model" @click="openRow(m)">
                            <span v-if="!sel.series && seriesTiles.length > 1" class="lw-model-brand">{{ seriesLabel(m.series) }}</span>
                            <span class="n">{{ m.name }}</span>
                            <span v-if="m.codes" class="c" :title="m.codes">{{ m.codes }}</span>
                            <span class="lw-model-foot">
                                <span class="lw-dim">{{ $tp('{n} part(s)', { n: m.parts }) }}</span>
                                <span v-if="draftsOf(m).length" class="spn-draft-tag">{{ $tp('{n} draft(s)', { n: draftsOf(m).length }) }}</span>
                            </span>
                        </button>
                    </div>
                    <div v-else-if="!loading" class="lw-msg">{{ nodeModels.length ? $tp('Nothing here with these filters') : $tp('No models here') }}</div>
                </template>

                <!-- ── a model: its parts ── -->
                <template v-else-if="catModel || sideGroup">
                    <div class="lw-mhead">
                        <span v-if="sideGroup" class="lw-mhead-icon lw-group-icon is-big"><i class="el-icon-folder-opened" /></span>
                        <brand-icon v-else :brand="catModel.brand" :size="28" class="lw-mhead-icon" />
                        <div class="lw-mhead-text">
                            <div class="lw-mtitle">{{ sideGroup ? sideGroup.name : catModel.name }}
                                <span class="lw-count">{{ itemsLoading ? '' : $tp('{n} item(s)', { n: items.length }) }}</span>
                                <el-button v-if="canCreate && catModel && !sideGroup" type="text" size="mini" icon="el-icon-edit" class="lw-rename"
                                    :title="$tp('Rename this model on its parts in Zoho')" @click="openRename">{{ $tp('Rename') }}</el-button></div>
                            <div v-if="modelSub" class="lw-msub" :title="modelSub">{{ modelSub }}</div>
                        </div>
                    </div>
                    <div v-if="model && model.note" class="spn-note"><i class="el-icon-info" /> {{ model.note }}</div>
                    <!-- a listed model's store category: what it creates is filed there -->
                    <div v-if="model && model.categoryId" class="spn-catline">
                        <i class="el-icon-collection-tag" />
                        <span class="spn-catline-label">{{ $tp('Store category') }}:</span>
                        <span class="spn-cat-path" :title="categoryPathOf(model)">{{ categoryPathOf(model) }}</span>
                        <el-button v-if="canCreate" type="text" size="mini" icon="el-icon-edit" @click="openLink(model)">{{ $tp('Change') }}</el-button>
                    </div>

                    <!-- the classifications, then their types -->
                    <div class="lw-chips lw-scroll">
                        <button type="button" class="lw-chip" :aria-pressed="String(classPick === 'all')" @click="pickClass('all')">
                            {{ $tp('All') }}<span class="k">{{ items.length }}</span></button>
                        <button v-for="g in groups" :key="g.key" type="button" class="lw-chip" :aria-pressed="String(classPick === g.key)" @click="pickClass(g.key)">
                            {{ $tp(g.label) }}<span class="k">{{ g.items.length }}</span></button>
                    </div>
                    <div v-if="subChips.filter(c => c.value !== NO_SUB).length > 1" class="lw-chips lw-small lw-scroll">
                        <button type="button" class="lw-chip" :aria-pressed="String(!subPick)" @click="subPick = ''">{{ $tp('Any') }}</button>
                        <button v-for="s in subChips" :key="s.value" type="button" class="lw-chip" :aria-pressed="String(subPick === s.value)" @click="subPick = s.value">
                            {{ s.label }}<span class="k">{{ s.count }}</span></button>
                    </div>

                    <div v-loading="itemsLoading" class="lw-grid lw-cards">
                        <!-- make one of the picked classification -->
                        <button v-for="c in leadCards" :key="c.key" type="button" class="lw-pcard lw-make" @click="c.open()">
                            <span class="lw-pic"><i class="el-icon-plus" /></span>
                            <span class="lw-info">
                                <span class="lw-name">{{ c.title }}</span>
                                <span class="lw-dim">{{ c.sub }}</span>
                            </span>
                        </button>
                        <!-- drafts — not in Zoho yet -->
                        <div v-for="d in shownDrafts" :key="d._id" class="lw-pcard lw-draft is-click" tabindex="0" @click="openDraft(d)" @keydown.enter="openDraft(d)">
                            <div class="lw-pic">
                                <img v-if="d.thumb" :src="d.thumb" alt="" loading="lazy">
                                <i v-else class="el-icon-edit-outline" />
                            </div>
                            <div class="lw-info">
                                <div class="lw-name">{{ d.name || $tp('(no name yet)') }}</div>
                                <div class="lw-meta">
                                    <span class="spn-draft-tag">{{ $tp('Draft') }}</span>
                                    <span class="lw-dim">{{ draftWhen(d) }}</span>
                                    <el-button v-if="canCreate" type="text" size="mini" icon="el-icon-delete" class="spn-dl-del lw-view" :title="$tp('Delete draft')" @click.stop="deleteDraft(d)" />
                                </div>
                            </div>
                        </div>
                        <!-- the model's items -->
                        <div v-for="it in shownItems" :key="it.itemId" :class="['lw-pcard', { 'is-click': canCreate, 'is-archived': it.archived }]"
                            :tabindex="canCreate ? 0 : -1" :title="canCreate ? $tp('See and change this item in Zoho') : ''" @click="canCreate && openEdit(it)" @keydown.enter="canCreate && openEdit(it)">
                            <div class="lw-pic">
                                <img v-if="it.imageUrl" v-zoho-img="it.itemId" :src="it.imageUrl" alt="" loading="lazy">
                                <i v-else class="el-icon-picture-outline" />
                            </div>
                            <div class="lw-info">
                                <div class="lw-name">{{ it.name }}</div>
                                <div class="lw-meta">
                                    <a class="lw-sku" :href="zohoLink(it.itemId)" target="_blank" rel="noopener" :title="$tp('Open in Zoho')" @click.stop>{{ $tp('SKU {sku}', { sku: it.sku || '—' }) }}</a>
                                    <span v-if="it.quality" class="lw-tag">{{ it.quality }}</span>
                                    <span v-if="it.createdHere" class="lw-tag is-new">{{ $tp('created here') }}</span>
                                    <span v-if="it.archived" class="lw-tag is-arch">{{ $tp('archived') }}</span>
                                    <span v-if="(it.compatibleModels || []).length > 1" class="lw-fits" :title="it.compatibleModels.join('\n')">{{ $tp('fits {n} models', { n: it.compatibleModels.length }) }}</span>
                                    <span v-if="canCreate" class="lw-view">{{ $tp('Edit') }} ›</span>
                                </div>
                            </div>
                        </div>
                        <!-- any other product for the model -->
                        <button v-for="c in tailCards" :key="c.key" type="button" class="lw-pcard lw-make" @click="c.open()">
                            <span class="lw-pic"><i class="el-icon-plus" /></span>
                            <span class="lw-info">
                                <span class="lw-name">{{ c.title }}</span>
                                <span class="lw-dim">{{ c.sub }}</span>
                            </span>
                        </button>
                    </div>
                    <div v-if="!itemsLoading && !leadCards.length && !shownDrafts.length && !shownItems.length" class="lw-msg">{{ $tp('Nothing here with these filters') }}</div>
                </template>
                <div v-else-if="!loading && sel.group" class="lw-msg">{{ $tp('No such group') }}
                    <div><el-button size="small" @click="go({})">{{ $tp('All brands') }}</el-button></div></div>
                <div v-else-if="!loading" class="lw-msg">{{ $tp('This model is not on the list (hidden or removed)') }}
                    <div><el-button size="small" @click="go({ brand: sel.brand, series: sel.series })">{{ $tp('Back to {name}', { name: sel.series ? seriesLabel(sel.series) : sel.brand }) }}</el-button></div></div>
            </div>
        </div>

        <!-- ── Rename a model: the Compatible Model on its parts in Zoho ── -->
        <el-dialog :visible.sync="renameVisible" :width="createNarrow ? '96%' : '680px'" append-to-body top="8vh" :close-on-click-modal="false" @closed="onRenameClosed">
            <div slot="title" class="spn-dlg-head"><i class="el-icon-edit" /> {{ $tp('Rename model') }}</div>
            <!-- a rename started (or one already running): its progress -->
            <template v-if="renameJob">
                <div class="rn-line"><b>{{ renameJob.from }}</b> → <b>{{ renameJob.to }}</b> <span class="lw-dim">· {{ renameJob.brand }}</span></div>
                <el-progress :percentage="renamePct" :status="renameJob.status === 'running' ? undefined : renameJob.failed || renameJob.status === 'stopped' ? 'warning' : 'success'" />
                <div class="rn-counts">
                    {{ $tp('{n} of {total} renamed', { n: renameJob.done, total: renameJob.total }) }}
                    <span v-if="renameJob.skipped"> · {{ $tp('{n} part(s) skipped', { n: renameJob.skipped }) }}</span>
                    <span v-if="renameJob.failed" class="rn-bad"> · {{ $tp('{n} part(s) failed', { n: renameJob.failed }) }}</span>
                </div>
                <div v-if="renameJob.status === 'running'" class="lw-dim">{{ $tp('One part at a time, to stay inside the Zoho limit the shop also uses — you can close this, it keeps going') }}</div>
                <div v-else-if="renameJob.status === 'stopped'" class="rn-bad">{{ $tp('It stopped before the end (the server restarted) — rename it again to finish the rest') }}</div>
                <div v-if="renameProblems.length" class="rn-list">
                    <div v-for="(p, i) in renameProblems" :key="i" class="rn-row">
                        <span class="rn-sku">{{ p.sku }}</span><span class="rn-name">{{ p.name }}</span>
                        <span :class="['rn-why', { 'rn-bad': p.state === 'failed' }]">{{ $tp(p.why) }}</span>
                    </div>
                </div>
            </template>
            <!-- the new name and what it changes -->
            <template v-else>
                <div class="rn-line"><span class="lw-dim">{{ renameFrom.brand }} ·</span> <b>{{ renameFrom.model }}</b></div>
                <el-input ref="renameInput" v-model="renameTo" size="small" maxlength="80" :placeholder="$tp('New name')" @input="onRenameInput" @keydown.enter.native="renameReady && startRename()" />
                <div v-if="renamePreview && renamePreview.error" class="rn-bad rn-gap">{{ $tp(renamePreview.error) }}</div>
                <div v-loading="renameLoading && !renamePreview" class="rn-what">
                    <template v-if="renamePreview">
                        <div class="rn-gap">{{ $tp('The Compatible Model changes on {n} part(s) in Zoho — item names stay as they are', { n: renamePreview.total }) }}</div>
                        <div v-if="renamePreview.merge" class="rn-warn"><i class="el-icon-warning-outline" />
                            {{ $tp('{name} is already a model ({n} parts) — the two become one', { name: renamePreview.merge.name, n: renamePreview.merge.parts }) }}</div>
                        <div v-if="renamePreview.te || renamePreview.inactive" class="lw-dim">{{ $tp('Left as they are: {te} SQT (TE) and {inactive} inactive item(s)', { te: renamePreview.te, inactive: renamePreview.inactive }) }}</div>
                        <div v-if="renamePreview.listing.length || renamePreview.drafts" class="lw-dim">{{ $tp('The Listing record of the model and {n} open draft(s) follow', { n: renamePreview.drafts }) }}</div>
                        <div v-if="renamePreview.total > renamePreview.max" class="rn-bad">{{ $tp('More than {n} parts — too many at once', { n: renamePreview.max }) }}</div>
                        <div v-if="renamePreview.items.length" class="rn-list">
                            <div v-for="it in renamePreview.items" :key="it.itemId" class="rn-row">
                                <span class="rn-sku">{{ it.sku }}</span><span class="rn-name">{{ it.name }}</span>
                                <span v-if="it.group" class="lw-tag">{{ groupNamed(it.group) ? groupNamed(it.group).name : it.group }}</span>
                            </div>
                        </div>
                    </template>
                </div>
            </template>
            <div slot="footer" class="spn-cfoot">
                <span class="spn-cfoot-sum" />
                <template v-if="renameJob">
                    <el-button size="small" @click="renameVisible = false">{{ $tp('Close') }}</el-button>
                    <el-button v-if="renameJob.status !== 'running'" type="primary" size="small" @click="openRenamed">{{ $tp('Open {name}', { name: renameJob.to }) }}</el-button>
                </template>
                <template v-else>
                    <el-button size="small" @click="renameVisible = false">{{ $tp('Cancel') }}</el-button>
                    <el-button type="primary" size="small" icon="el-icon-edit" :disabled="!renameReady" :loading="renameStarting" @click="startRename">
                        {{ $tp('Rename {n} part(s) in Zoho', { n: renamePreview ? renamePreview.total : 0 }) }}</el-button>
                </template>
            </div>
        </el-dialog>

        <!-- ── Create one Zoho item ──────────────────────────────────── -->
        <el-dialog :visible.sync="createVisible" width="min(1040px, 96vw)" top="3vh" append-to-body
            :close-on-click-modal="false" custom-class="ped-dlg" @opened="onCreateOpened" @closed="clearCreateFiles(); clearVariants()">
            <!-- what is being made: the model, the part and its Zoho fields -->
            <div slot="title" class="pd-head">
                <span class="pd-head-icon"><line-icon name="plus" /></span>
                <div class="pd-head-main">
                    <div class="pd-head-title">{{ $tp('Create in Zoho Inventory') }}
                        <span v-if="createDraftId" class="spn-draft-tag">{{ $tp('Draft') }}</span></div>
                    <div v-if="createRow || createLoose" class="pd-head-sub">
                        <b>{{ createRow ? createRow.compatibleModel : (createForm.compatibleModels.join(' / ') || $tp('New product')) }}</b>
                        <span v-if="createPart" class="spn-ct-part">{{ $tp(createPart.label) }}</span>
                        <template v-if="createDefaults">
                            <span v-if="createClass.classification" class="pd-meta">{{ $tp('Classification') }}: <b>{{ createClass.classification }}<template v-if="createClass.subClassification"> / {{ createClass.subClassification }}</template></b></span>
                            <span v-if="createDeviceBrand" class="pd-meta">{{ $tp('Device Brand') }}: <b>{{ createDeviceBrand }}</b></span>
                            <span v-if="createSeries" class="pd-meta">{{ $tp('Device Series') }}: <b>{{ createSeries }}</b></span>
                        </template>
                    </div>
                </div>
            </div>

            <!-- a screenshot pasted anywhere in the form becomes a photo -->
            <el-form label-position="top" size="small" class="spn-cf" @submit.native.prevent @paste.native="onCreatePaste">
                <div class="spn-cf-main">
                    <form-card icon="book" :title="$tp('Basic Information')" :sub="$tp('Core product details and classification.')">
                    <el-form-item>
                        <span slot="label">{{ $tp('Item name') }} <span class="spn-req">*</span></span>
                        <!-- long names (models, codes, quality) read whole; Enter doesn't break the line -->
                        <el-input ref="nameInput" v-model="createForm.name" type="textarea" :autosize="{ minRows: 1, maxRows: 4 }" resize="none"
                            maxlength="200" show-word-limit class="spn-name" @keydown.native.enter.prevent />
                        <div class="pd-help">{{ $tp('Product name as it will appear in inventory (max 200 characters).') }}</div>
                    </el-form-item>
                    <!-- the models in the name follow the Compatible Models (2026-10-20) -->
                    <div v-if="nameFollow.create.note === 'updated'" class="spn-follow"><i class="el-icon-refresh" />
                        {{ $tp('The models in the name follow the Compatible Models below.') }}
                        <el-button type="text" size="mini" @click="undoFollow('create')">{{ $tp('Undo') }}</el-button></div>
                    <div v-else-if="nameFollow.create.note === 'manual'" class="spn-price-warn"><i class="el-icon-warning-outline" />
                        {{ $tp('This name has no "… Compatible …" — change the models in it by hand.') }}</div>
                    <div v-if="createForm.name.length > 200" class="spn-price-warn"><i class="el-icon-warning-outline" />
                        {{ $tp('{n} characters — Zoho takes 200 at most', { n: createForm.name.length }) }}</div>
                    <!-- not under a model: the Device Brand (its models are the Compatible Models' list) -->
                    <el-form-item v-if="createLoose">
                        <span slot="label">{{ $tp('Device Brand') }} <span class="spn-req">*</span></span>
                        <el-select v-model="createLoose.deviceBrand" filterable :placeholder="$tp('Pick the brand')" style="width:100%" @change="onLooseBrand">
                            <el-option v-for="b in catalog" :key="b.name" :label="b.name" :value="b.name" />
                        </el-select>
                    </el-form-item>
                    <!-- any other product: its Zoho classification (sets the qualities and the price formula) -->
                    <div v-if="isOther" class="spn-row">
                        <el-form-item class="spn-col">
                            <span slot="label">{{ $tp('Classification') }} <span class="spn-req">*</span></span>
                            <el-select v-model="createForm.classification" filterable :placeholder="$tp('Pick the classification')" style="width:100%" @change="onClassification">
                                <el-option v-for="c in classifications" :key="c.value" :label="classLabel(c.value)" :value="c.value" />
                            </el-select>
                        </el-form-item>
                        <el-form-item class="spn-col">
                            <span slot="label">{{ $tp('Sub Classification') }}
                                <el-tooltip :content="$tp('The ones Zoho items of this classification use; a new one can be typed.')" placement="top">
                                    <i class="el-icon-info spn-help" /></el-tooltip></span>
                            <el-select v-model="createForm.subClassification" filterable allow-create clearable default-first-option
                                :disabled="!createForm.classification" :placeholder="$tp('None')" style="width:100%">
                                <el-option v-for="s in subOptions" :key="s" :label="s" :value="s" />
                            </el-select>
                        </el-form-item>
                    </div>
                    <div class="spn-row">
                        <el-form-item class="spn-col">
                            <span slot="label">{{ $tp('SKU') }}
                                <el-tooltip :content="$tp('The next free number in the parts range; checked in Zoho before creating.')" placement="top">
                                    <i class="el-icon-info spn-help" /></el-tooltip></span>
                            <!-- the only field that asks Zoho: it fills in on its own -->
                            <el-input v-model="createForm.sku" :placeholder="skuLoading ? $tp('Finding the next free SKU…') : ''"
                                :suffix-icon="skuLoading ? 'el-icon-loading' : ''" />
                        </el-form-item>
                        <el-form-item class="spn-col">
                            <span slot="label">{{ $tp('Quality') }}
                                <el-tooltip :content="qualityListed ? $tp('The qualities this classification comes in (iMobile Listing → Qualities).') : $tp('Every quality in use — this classification has no list on iMobile Listing → Qualities yet.')" placement="top">
                                    <i class="el-icon-info spn-help" /></el-tooltip></span>
                            <!-- the part's classification's qualities (iMobile Listing → Qualities);
                                 with no list there: the register's, most used first, and a new one can be typed -->
                            <el-select v-model="createForm.quality" clearable filterable :allow-create="!qualityListed" default-first-option
                                :placeholder="$tp('None')" style="width:100%" @change="onQuality">
                                <el-option v-for="q in qualityOptions" :key="q" :label="q" :value="q" />
                            </el-select>
                        </el-form-item>
                    </div>
                    <el-form-item>
                        <span slot="label">{{ $tp('Category') }} <span class="spn-req">*</span>
                            <el-tooltip :content="createLoose ? $tp('The store category the item is filed in — suggested from where this model has its parts') : $tp('The store category the model is linked to — every item created for it is filed there.')" placement="top">
                                <i class="el-icon-info spn-help" /></el-tooltip></span>
                        <!-- not under a listed model (2026-12-23): picked here -->
                        <div v-if="createLoose" v-loading="categoriesLoading && !categories.length" class="spn-cat">
                            <el-cascader v-model="createForm.categoryId" :options="categoryTree" :props="CATEGORY_PROPS" :filter-method="categoryFilter"
                                filterable clearable :placeholder="$tp('Pick the category')" class="spn-cat-pick" />
                            <el-tooltip :content="$tp('Read the categories again from Zoho (after adding one on the Categories page)')" placement="top">
                                <el-button size="small" icon="el-icon-refresh" :loading="categoriesLoading" @click="loadCategories(true)" />
                            </el-tooltip>
                        </div>
                        <!-- a listed model's link (2026-10-16), not picked per item; a model
                             without one is linked here first -->
                        <div v-else-if="createRow && createRow.categoryId" class="spn-cat-linked">
                            <i class="el-icon-collection-tag" /><span class="spn-cat-path" :title="categoryPathOf(createRow)">{{ categoryPathOf(createRow) }}</span>
                            <el-button v-if="canCreate" type="text" size="mini" icon="el-icon-edit" @click="openLink(createRow)">{{ $tp('Change') }}</el-button>
                        </div>
                        <div v-else class="spn-cat-unlinked">
                            <span><i class="el-icon-warning" /> {{ $tp('{model} is not linked to a store category yet', { model: createRow ? createRow.model : '' }) }}</span>
                            <el-button type="primary" plain size="mini" icon="el-icon-link" @click="openLink(createRow)">{{ $tp('Link a category') }}</el-button>
                        </div>
                    </el-form-item>
                    </form-card>

                    <form-card icon="coins" :title="$tp('Pricing')" :sub="$tp('Cost, selling price, and tier pricing with formula helpers.')"
                        :hint="$tp('The price lists are written to Zoho after the item is made; blank ones stay unset.')">
                    <!-- the cost: Zoho's purchase price, and what the four lists are worked out from -->
                    <div class="spn-cost">
                        <div class="spn-price">
                            <span class="spn-price-label">{{ $tp('Cost price') }}
                                <el-tooltip :content="$tp('Goes to Zoho as the purchase price; the four price lists are worked out from it with the pricing formula. Leave it blank when it is not known yet — set it later in Listing → Edit or on Price Monitoring.')" placement="top">
                                    <i class="el-icon-info spn-help" /></el-tooltip></span>
                            <el-input-number v-model="createForm.cost" size="small" :min="0" :precision="2" :controls="false" class="spn-money"
                                :placeholder="$tp('Not set')" style="width:100%" @change="onCost" />
                        </div>
                        <div class="spn-price">
                            <span class="spn-price-label">{{ $tp('Selling price') }}
                                <el-tooltip :content="$tp('9999.99 is the usual placeholder until the price is set.')" placement="top">
                                    <i class="el-icon-info spn-help" /></el-tooltip></span>
                            <el-input-number v-model="createForm.rate" size="small" :min="0" :precision="2" :controls="false" class="spn-money" style="width:100%" />
                        </div>
                        <el-button v-if="formulaOff" size="small" class="pd-formula" @click="applyFormula(true)"><line-icon name="calculator" /> {{ $tp('Use the formula prices') }}</el-button>
                    </div>
                    <div class="spn-prices">
                        <div v-for="p in PRICE_LISTS" :key="p.list" class="spn-price">
                            <span class="spn-price-label">{{ p.label }}</span>
                            <el-input-number v-model="createForm.prices[p.list]" size="small" :min="0" :precision="2" :controls="false" class="spn-money"
                                :placeholder="$tp('Not set')" style="width:100%" />
                            <!-- changed from (or blank against) the formula: its price, click to use it -->
                            <span v-if="formulaPrices && offFormula(p.list)" class="spn-ref" :title="$tp('Use the formula price')"
                                @click="createForm.prices[p.list] = formulaPrices[p.list]">{{ $tp('Formula') }} ${{ formulaPrices[p.list].toFixed(2) }}</span>
                        </div>
                    </div>
                    <div v-for="w in priceWarnings" :key="w" class="spn-price-warn"><i class="el-icon-warning-outline" /> {{ w }}</div>
                    </form-card>

                    <form-card icon="phone" :title="$tp('Compatible Models')" :sub="$tp('Device models that this part is compatible with.')"
                        :hint="$tp('Goes into the Compatible Model field in Zoho. One item can fit several models — it then counts for each of them.')">
                    <!-- every model of the brand on the page; the part counts for each one picked -->
                    <el-form-item class="spn-fits-item">
                        <el-select v-model="createForm.compatibleModels" multiple filterable :allow-create="!!createLoose" default-first-option style="width:100%"
                            :disabled="!!createLoose && !createLoose.deviceBrand" :placeholder="$tp('Pick every model this part fits')" @change="followModels('create')">
                            <el-option v-for="m in modelOptions" :key="m" :label="m" :value="m" />
                        </el-select>
                    </el-form-item>
                    </form-card>
                </div>

                <!-- the Missing Images picker (compact); uploaded to the item
                     once it exists, the first becomes its main image -->
                <div class="spn-cf-side">
                    <form-card icon="image" :title="variantMode ? $tp('Product photos') : $tp('Photos')" :count="createFiles.length"
                        :sub="variantMode ? $tp('Shown in listings, search and for every variant. None? The first variant\'s first photo is used.') : $tp('Add product photos (up to {n}).', { n: MAX_PHOTOS })">
                        <image-picker ref="photoPicker" v-model="createFiles" :max="MAX_PHOTOS" :disabled="creating" compact />
                    </form-card>

                    <!-- a product with variants (2026-10-30; under the product photos, and
                         not only colours — user 2026-10-30): a Zoho item group, one item
                         per variant, one product with a picker in the store -->
                    <form-card icon="layers" :title="$tp('Variants')" :sub="$tp('Other color/style variants of this item.')"
                        :hint="$tp('Each variant becomes its own Zoho item (its own SKU, stock and photos) under one product — the website shows them as options to pick.')"
                        :count="variantMode ? createVariants.length : 0">
                        <div class="pd-switch">
                            <el-switch :value="variantMode" :disabled="creating" :active-text="$tp('This product has variants')" @change="onVariantMode" />
                        </div>
                        <variant-rows v-if="variantMode" v-model="createVariants" :base-sku="String(createForm.sku || '').trim()" :disabled="creating" :max="MAX_PHOTOS" />
                    </form-card>
                </div>
            </el-form>

            <div slot="footer" class="pd-foot">
                <el-button v-if="createDraftId" type="text" size="small" icon="el-icon-delete" class="spn-dl-del" :disabled="creating || draftSaving"
                    @click="deleteDraft({ _id: createDraftId, name: createForm.name })">{{ $tp('Delete draft') }}</el-button>
                <div class="pd-status"><span>{{ createSummary }}</span></div>
                <el-button size="small" :disabled="creating || draftSaving" @click="createVisible = false">{{ $tp('Cancel') }}</el-button>
                <!-- kept here, not in Zoho: open it again later to change or submit -->
                <el-button size="small" icon="el-icon-document" :loading="draftSaving" :disabled="creating" @click="saveDraft()">{{ $tp('Save draft') }}</el-button>
                <!-- a model without a store category creates nothing until it is linked -->
                <el-button type="primary" size="small" icon="el-icon-check" :loading="creating" :disabled="draftSaving || (skuLoading && !createForm.sku) || !createCategoryId"
                    @click="submitCreate">{{ variantMode ? $tp('Create {n} variants', { n: namedVariants.length }) : $tp('Create item') }}</el-button>
            </div>
        </el-dialog>

        <!-- ── An existing item, as Zoho has it (user ask 2026-10-20: "a dialog
             like Create in Zoho Inventory that shows the product detail and can
             update the item") — only what is changed goes to Zoho; its own
             component since 2026-10-21 (components/ProductEditDialog.vue),
             shared with Listing → New Products ────────── -->
        <product-edit-dialog :visible.sync="editVisible" :item-id="editItemId" :context="editContext" :model="editModel" @saved="refresh" />

        <!-- ── Link a model to its store category (user ask 2026-10-16) ──
             an existing category, or a new one made here under a parent;
             every item created for the model is filed there. -->
        <el-dialog :visible.sync="linkVisible" :width="createNarrow ? '96%' : '600px'" append-to-body top="12vh" :close-on-click-modal="false">
            <div slot="title" class="spn-dlg-head"><i class="el-icon-collection-tag" /> {{ $tp('Store category for {model}', { model: linkRow ? (linkRow.compatibleModel || linkRow.model) : '' }) }}</div>
            <div class="spn-link-text">{{ $tp('Every item created for this model is filed under this category.') }}</div>
            <el-radio-group v-if="canManageCategories" v-model="linkForm.mode" size="small" class="spn-link-mode">
                <el-radio-button label="pick">{{ $tp('Pick an existing one') }}</el-radio-button>
                <el-radio-button label="new">{{ $tp('Create a new one') }}</el-radio-button>
            </el-radio-group>
            <div v-loading="categoriesLoading && !categories.length">
                <template v-if="linkForm.mode === 'pick'">
                    <div class="spn-cat">
                        <!-- any level can be picked; typing searches the whole path -->
                        <el-cascader v-model="linkForm.categoryId" :options="categoryTree" :props="CATEGORY_PROPS" :filter-method="categoryFilter"
                            filterable clearable :placeholder="$tp('Pick the category')" class="spn-cat-pick" />
                        <el-tooltip :content="$tp('Read the categories again from Zoho (after adding one on the Categories page)')" placement="top">
                            <el-button size="small" icon="el-icon-refresh" :loading="categoriesLoading" @click="loadCategories(true)" />
                        </el-tooltip>
                    </div>
                    <!-- one with the model's name, if there is: a click picks it -->
                    <div v-if="linkSuggestion && linkSuggestion !== linkForm.categoryId" class="spn-cat-hint">
                        {{ $tp('Same name as the model') }}: <el-button type="text" size="mini" @click="linkForm.categoryId = linkSuggestion">{{ categoryPath(linkSuggestion) }}</el-button></div>
                </template>
                <el-form v-else label-position="top" size="small" class="spn-link-new" @submit.native.prevent>
                    <el-form-item :label="$tp('Name')">
                        <el-input v-model="linkForm.name" maxlength="200" />
                    </el-form-item>
                    <el-form-item :label="$tp('Under')">
                        <el-cascader v-model="linkForm.parentId" :options="categoryTree" :props="CATEGORY_PROPS" :filter-method="categoryFilter"
                            filterable clearable :placeholder="$tp('Pick the parent category')" style="width:100%" />
                    </el-form-item>
                    <div class="spn-cat-hint">{{ $tp('Visible on the store; not added to the site menu.') }}</div>
                </el-form>
            </div>
            <div slot="footer" class="spn-cfoot">
                <el-button v-if="linkRow && linkRow.categoryId" type="text" size="small" icon="el-icon-close" class="spn-dl-del" :disabled="linkSaving" @click="saveLink(true)">{{ $tp('Unlink') }}</el-button>
                <span class="spn-cfoot-sum" />
                <el-button size="small" :disabled="linkSaving" @click="linkVisible = false">{{ $tp('Cancel') }}</el-button>
                <el-button type="primary" size="small" :icon="linkForm.mode === 'new' ? 'el-icon-plus' : 'el-icon-link'" :loading="linkSaving" @click="saveLink(false)">
                    {{ linkForm.mode === 'new' ? $tp('Create & link') : $tp('Link') }}</el-button>
            </div>
        </el-dialog>

        <!-- ── Add / edit a model ────────────────────────────────────── -->
        <!-- user 2026-10-19: any brand, the series picked from the brand's
             list, the store category linked here; no Compatible Model / Other
             names (the brand's rule fills the Compatible Model) -->
        <el-dialog :visible.sync="modelVisible" :width="createNarrow ? '96%' : '600px'" append-to-body :close-on-click-modal="false">
            <div slot="title" class="spn-dlg-head"><i class="el-icon-mobile-phone" /> {{ modelForm._id ? $tp('Edit model') : $tp('Add model') }}</div>
            <el-form label-position="top" size="small" @submit.native.prevent>
                <div class="spn-row">
                    <el-form-item class="spn-col">
                        <span slot="label">{{ $tp('Brand') }} <span class="spn-req">*</span></span>
                        <el-select v-model="modelForm.brand" :disabled="!!modelForm._id" filterable :placeholder="$tp('Pick the brand')" style="width:100%" @change="onModelBrand">
                            <el-option v-for="b in brands" :key="b.value" :label="b.label" :value="b.value" />
                        </el-select>
                    </el-form-item>
                    <el-form-item class="spn-col">
                        <span slot="label">{{ $tp('Series') }} <span class="spn-req">*</span></span>
                        <!-- the brand's series (this page's, then Zoho's Device Series); a new one can be typed -->
                        <el-select v-model="modelForm.series" filterable allow-create default-first-option :disabled="!modelForm.brand"
                            :placeholder="modelForm.brand ? $tp('Pick or type a series') : $tp('Pick the brand first')" style="width:100%" @change="onModelSeries">
                            <el-option v-for="s in modelBrandSeries" :key="s" :label="s" :value="s" />
                        </el-select>
                    </el-form-item>
                </div>
                <div class="spn-row">
                    <el-form-item class="spn-col">
                        <span slot="label">{{ $tp('Model') }} <span class="spn-req">*</span>
                            <el-tooltip :content="$tp('The models Zoho already has parts for in this series (not on this page yet) — or type a new one.')" placement="top">
                                <i class="el-icon-info spn-help" /></el-tooltip></span>
                        <!-- user 2026-10-19: picked from what Zoho has in the series, or typed new -->
                        <el-select v-model="modelForm.pick" filterable allow-create default-first-option clearable :loading="zohoModelsLoading"
                            :placeholder="modelForm.series ? (modelBrand.modelHint || $tp('Pick or type the model')) : $tp('Pick the series first')"
                            :no-data-text="$tp('Type the model name')" popper-class="spn-model-pop" style="width:100%" @change="onModelPick">
                            <el-option v-for="o in zohoModels" :key="o.compatibleModel" :label="o.model + (o.codes.length ? ' (' + o.codes.join(' / ') + ')' : '')" :value="o.compatibleModel">
                                <span>{{ o.model }}</span><span v-if="o.codes.length" class="spn-dim"> ({{ o.codes.join(' / ') }})</span>
                                <span class="spn-opt-meta">{{ $tp('{n} part(s) in Zoho', { n: o.items }) }}</span>
                            </el-option>
                        </el-select>
                    </el-form-item>
                    <el-form-item :label="$tp('Model codes')" class="spn-col">
                        <el-input v-model="modelForm.codes" :placeholder="modelBrand.codesHint ? $tp('{hint}, comma separated', { hint: modelBrand.codesHint }) : $tp('comma separated')" @input="modelForm.cm = ''" />
                    </el-form-item>
                </div>

                <!-- the store category every item of the model is filed under -->
                <el-form-item>
                    <span slot="label">{{ $tp('Store category') }} <span v-if="!modelForm._id" class="spn-req">*</span>
                        <el-tooltip :content="$tp('Every item created for this model is filed under this category.')" placement="top">
                            <i class="el-icon-info spn-help" /></el-tooltip></span>
                    <el-radio-group v-if="canManageCategories" v-model="modelForm.catMode" size="mini" class="spn-link-mode" @change="onModelCatMode">
                        <el-radio-button label="pick">{{ $tp('Pick an existing one') }}</el-radio-button>
                        <el-radio-button label="new">{{ $tp('Create a new one') }}</el-radio-button>
                    </el-radio-group>
                    <div v-loading="categoriesLoading && !categories.length">
                        <template v-if="modelForm.catMode === 'pick'">
                            <div class="spn-cat">
                                <el-cascader v-model="modelForm.categoryId" :options="categoryTree" :props="CATEGORY_PROPS" :filter-method="categoryFilter"
                                    filterable clearable :placeholder="$tp('Pick the category')" class="spn-cat-pick" />
                                <el-tooltip :content="$tp('Read the categories again from Zoho (after adding one on the Categories page)')" placement="top">
                                    <el-button size="small" icon="el-icon-refresh" :loading="categoriesLoading" @click="loadCategories(true)" />
                                </el-tooltip>
                            </div>
                            <!-- one with the model's name, if there is: a click picks it -->
                            <div v-if="!modelForm.partsCategory && modelCatSuggestion && modelCatSuggestion !== modelForm.categoryId" class="spn-cat-hint">
                                {{ $tp('Same name as the model') }}: <el-button type="text" size="mini" @click="modelForm.categoryId = modelCatSuggestion">{{ categoryPath(modelCatSuggestion) }}</el-button></div>
                            <div v-else-if="!modelForm.partsCategory && !modelForm.categoryId && !modelForm._id && canManageCategories && modelForm.model.trim()" class="spn-cat-hint">
                                {{ $tp('No category with the model\'s name yet') }} — <el-button type="text" size="mini" @click="modelForm.catMode = 'new'; onModelCatMode('new')">{{ $tp('Create a new one') }}</el-button></div>
                        </template>
                        <div v-else class="spn-row">
                            <el-input v-model="modelForm.catName" maxlength="200" class="spn-col" :placeholder="$tp('Name')" @input="modelForm.catNameTouched = true" />
                            <el-cascader v-model="modelForm.catParentId" :options="categoryTree" :props="CATEGORY_PROPS" :filter-method="categoryFilter"
                                filterable clearable :placeholder="$tp('Under')" class="spn-col" @change="modelForm.catParentTouched = true" />
                        </div>
                        <div v-if="modelForm.catMode === 'new'" class="spn-cat-hint">{{ $tp('Visible on the store; not added to the site menu.') }}</div>
                        <!-- the model picked from Zoho's list: where its parts already are (linking never moves them) -->
                        <template v-if="modelForm.partsCategory">
                            <div v-if="!partsElsewhere()" class="spn-cat-hint"><i class="el-icon-success" />
                                {{ $tp('{n} of its {total} parts in Zoho are in this category already.', { n: modelForm.partsCategory.parts, total: modelForm.partsCategory.total }) }}</div>
                            <div v-else class="spn-cat-warn"><i class="el-icon-warning" />
                                {{ $tp('{n} of its parts in Zoho are in {path} and stay there — only items created from this page go to the category above.', { n: modelForm.partsCategory.parts, path: partsCategoryPath() }) }}
                                <el-button type="text" size="mini" @click="modelForm.catMode = 'pick'; modelForm.categoryId = modelForm.partsCategory.id">{{ $tp('Use that one') }}</el-button></div>
                        </template>
                    </div>
                </el-form-item>

                <el-form-item :label="$tp('Note')">
                    <el-input v-model="modelForm.note" maxlength="200" />
                </el-form-item>
            </el-form>
            <span slot="footer">
                <el-button size="small" :disabled="modelSaving" @click="modelVisible = false">{{ $tp('Cancel') }}</el-button>
                <el-button type="primary" size="small" icon="el-icon-check" :loading="modelSaving" @click="submitModel">{{ $tp('Save') }}</el-button>
            </span>
        </el-dialog>
    </div>
</template>

<script>
import BrandIcon from '@/views/zohoInventory/components/BrandIcon'
import ImagePicker from '@/views/zohoInventory/components/ImagePicker'
import ProductEditDialog from './components/ProductEditDialog'
import VariantRows from './components/VariantRows'
import FormCard from './components/FormCard'
import LineIcon from './components/LineIcon'
import { hasPermission } from '@/utils/permission'
import { listNewProducts, searchNewProducts, newProductCatalog, newProductCatalogItems, renameModelPreview, startModelRename, getModelRename, addNewProductModel, updateNewProductModel, newProductModelOptions, nextNewProductSku, newProductCategories, createNewProductItem, saveNewProductDraft, updateNewProductDraft, getNewProductDraft, deleteNewProductDraft } from '@/api/sparePartsPurchase'
import { createCategory } from '@/api/website'
import {
    zohoLink, formulaPricesFor, priceFamilyOf, CATEGORY_PROPS, categoryIndex, pickableCategories as pickableOf, categoryTreeOf, categoryPathIn, categoryFilter,
    PRICE_LISTS, blankPrices, swapModelsInName, blankFollow, modelsNamePartFor, withQualityTag, priceWarningsFor, newestModelFirst, blankVariant
} from './shared'

// the order the classifications are shown in
const CLASS_ORDER = ['Screen', 'Housing', 'Middle Frame', 'BackCover', 'Battery', 'Small Parts', 'IC', 'Tools', 'Accessory', 'Other']
const CLASS_LABELS = { BackCover: 'Back Cover', '': 'Unclassified' }
// any product beyond the brand's needed parts: its classification is picked
// in the dialog (part "other" on the server)
const OTHER = 'other'
// a model's type chips: the items with no Sub Classification
const NO_SUB = '\u0000none'
// a brand's models no part gives a Device Series (the catalogue's own name)
const OTHER_MODELS = 'Other models'
// a search / filter word against one word of a name: its start — a word with
// a number must not run on into more digits ("13" is not "130")
const tokensOf = s => String(s || '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
const tokenHit = (t, w) => t.startsWith(w) && !(/\d/.test(w) && /\d/.test(t.charAt(w.length)))
const otherPart = () => ({ key: OTHER, label: 'Other product', classification: '', subClassification: '', priceFamily: null })
// the Add / Edit Model dialog: the model, and its store category — an
// existing one (pick) or one made here (new: name + parent; the *Touched
// flags stop the suggestions overwriting what was typed / picked)
// `pick` is the Model list's value (a Zoho Compatible Model, or the typed
// name); `cm` the Compatible Model picked from Zoho, sent on save
// `partsCategory`: where the picked model's parts already sit in Zoho
// ({ id, name, parts, total }) — linked by default, a warning if another is chosen
const blankModelForm = () => ({ _id: null, brand: '', series: '', model: '', pick: '', cm: '', codes: '', note: '', catMode: 'pick', categoryId: '', catName: '', catParentId: '', catNameTouched: false, catParentTouched: false, linkedId: '', partsCategory: null })
// names compared without case, spaces or punctuation
const looseName = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '')
// PRICE_LISTS, blankPrices, swapModelsInName, blankFollow (and fitKey): ./shared since 2026-10-21 — the product dialog uses them too
// photos on a new item — as on Missing Images (types / 7 MB: ImagePicker)
const MAX_PHOTOS = 10
// the create / draft fields sent as JSON in a multipart form
const JSON_FIELDS = ['compatibleModels', 'prices', 'variants']
// a brand's own short name in the store's category names ("MOTO G57")
const BRAND_SHORT = { Motorola: ['moto'] }
// the category list is read again after this long
const CATEGORIES_TTL = 10 * 60 * 1000

export default {
    name: 'SppNewProducts',
    components: { BrandIcon, ImagePicker, ProductEditDialog, VariantRows, FormCard, LineIcon },
    data() {
        return {
            loading: false,
            brands: [],
            qualities: [],
            // { classification: [qualities] } from iMobile Listing → Qualities
            qualitiesByClass: {},
            // any other product: Zoho's classifications [{ value, subs: [{ value }] }]
            // and the price formula each takes
            classifications: [],
            priceFamilies: {},
            // this page's own models (Add model): their store category link, codes, drafts
            rows: [],
            // the brands and models, like the Listing Widget (GET /new-products/catalog):
            // [{ name (Device Brand), key, parts, models, series: [{ name, key, parts, models: [{ name, parts, cat, listingId }] }] }]
            catalog: [],
            catalogCounts: { brands: 0, models: 0, parts: 0 },
            sideGroups: [], // items shown on their own (阿姨): { key, name, parts }
            // where you are — from the address (?brand=&series=&model=):
            // { type: '' (all brands) | brand | series | model, brand (Device Brand), series, model (Compatible Model) }
            sel: { type: '', brand: '', series: '', model: '', group: '' },
            // the search box: what is typed, what was searched, the parts found
            q: '',
            searchQ: '',
            searchItems: [],
            searchMore: false,
            searchLoading: false,
            searchSeq: 0,
            // a brand / series: the models' filter
            modelFilter: '',
            // a model: the classification chip ('all' or a group key) and the type chip
            classPick: 'all',
            subPick: '',
            NO_SUB,
            OTHER_MODELS,
            // the picked model's items
            items: [],
            itemsLoading: false,
            itemsSeq: 0,
            // create-item dialog
            createVisible: false,
            createRow: null,
            // a product not under a listed model (2026-12-23): { deviceBrand, key } —
            // the store category is createForm.categoryId then
            createLoose: null,
            createPart: null,
            createDefaults: null,
            skuLoading: false,
            createFiles: [],
            // a product with variants (2026-10-30): the rows — title + photos (components/VariantRows)
            variantMode: false,
            createVariants: [],
            createNarrow: false,
            // the quality whose [tag] is on the name now
            appliedQuality: '',
            // drafts: the open ones (from the list), and the one in the dialog
            drafts: [],
            draftsOpen: false,
            createDraftId: null,
            draftSaving: false,
            MAX_PHOTOS,
            skuSeq: 0,
            placeholderRate: 9999.99,
            createForm: { name: '', sku: '', quality: '', rate: undefined, cost: undefined, compatibleModels: [], prices: blankPrices(), classification: '', subClassification: '', categoryId: '' },
            // linking a model to its store category
            linkVisible: false,
            linkRow: null,
            linkForm: { mode: 'pick', categoryId: '', name: '', parentId: '' },
            linkSaving: false,
            PRICE_LISTS,
            // the pricing formula from the server (utils/priceRules PRICE_FORMULAS),
            // and the prices it last filled in (a list still showing them is "untouched")
            priceFormulas: {},
            lastAuto: null,
            // the store categories (Zoho Commerce), flat as the server sends them
            categories: [],
            categoriesAt: 0,
            categoriesLoading: false,
            CATEGORY_PROPS,
            creating: false,
            // add / edit model dialog
            modelVisible: false,
            modelForm: blankModelForm(),
            // the Model list: what Zoho has in the picked brand + series
            zohoModels: [],
            zohoModelsLoading: false,
            zohoModelsSeq: 0,
            modelSaving: false,
            // the product dialog (components/ProductEditDialog.vue): which item
            editVisible: false,
            editFromSearch: false, // Edit opened from a search result: the part may not fit the open model
            // Rename model: the model, the new name, what it changes, the job
            renameVisible: false,
            renameFrom: { brand: '', model: '' },
            renameTo: '',
            renamePreview: null,
            renameLoading: false,
            renameSeq: 0,
            renameStarting: false,
            renameJob: null,
            editItemId: '',
            // the name following the Compatible Models (the create dialog)
            nameFollow: { create: blankFollow() }
        }
    },
    computed: {
        canCreate() {
            return this.can('listing:product:create') // iMobile Listing since 2026-10-16
        },
        // this page's own models by id
        rowById() {
            const map = {}
            for (const r of this.rows) map[r._id] = r
            return map
        },
        // every model of the catalogue, flat: { id, brand, key, series, name, parts, cat, listingId, codes }
        catModels() {
            const out = []
            for (const b of this.catalog) {
                for (const x of b.series) {
                    for (const m of x.models) {
                        const row = m.listingId ? this.rowById[m.listingId] : null
                        // a listed model's codes the name doesn't already say ("Galaxy S26 (S942)")
                        const lower = m.name.toLowerCase()
                        const codes = row ? (row.codes || []).filter(c => c && !lower.includes(String(c).toLowerCase())) : []
                        out.push({
                            id: `${b.name}|${m.name}`.toLowerCase(), brand: b.name, key: x.key || '', series: x.name, name: m.name, parts: m.parts,
                            cat: m.cat || '', listingId: m.listingId || '', codes: codes.join(' / ')
                        })
                    }
                }
            }
            return out
        },
        // the open drafts by catalogue model: a listed model's, and the ones made
        // outside a model under each model they name
        draftsByCat() {
            const byListing = {}
            for (const m of this.catModels) if (m.listingId) (byListing[m.listingId] = byListing[m.listingId] || []).push(m.id)
            const out = {}
            const add = (id, d) => { const list = out[id] = out[id] || []; if (!list.includes(d)) list.push(d) }
            for (const d of this.drafts) {
                if (d.modelId) (byListing[d.modelId] || []).forEach(id => add(id, d))
                else for (const cm of d.compatibleModels || []) add(`${d.deviceBrand}|${cm}`.toLowerCase(), d)
            }
            return out
        },
        // the picked model: the catalogue's, and this page's own record of it (if listed)
        catModel() {
            if (this.sel.type !== 'model') return null
            const id = `${this.sel.brand}|${this.sel.model}`.toLowerCase()
            return this.catModels.find(m => m.id === id) || null
        },
        // Rename model: the new name as sent, whether it can start, the progress
        renameName() {
            return String(this.renameTo || '').replace(/\s+/g, ' ').trim()
        },
        renameReady() {
            const p = this.renamePreview
            return !!p && !this.renameLoading && !this.renameJob && p.to === this.renameTo && !p.error && !!this.renameName &&
                this.renameName !== this.renameFrom.model && p.total <= p.max && (p.total > 0 || p.listing.length > 0)
        },
        renamePct() {
            const j = this.renameJob
            if (!j || !j.total) return j && j.status !== 'running' ? 100 : 0
            return Math.min(100, Math.round(((j.done + j.failed + j.skipped) / j.total) * 100))
        },
        renameProblems() {
            return this.renameJob ? this.renameJob.items.filter(i => i.state === 'failed' || i.state === 'skipped') : []
        },
        // the open side group (?group=)
        sideGroup() {
            return this.sel.type === 'group' ? this.groupNamed(this.sel.group) : null
        },
        model() {
            return this.catModel && this.catModel.listingId ? this.rowById[this.catModel.listingId] || null : null
        },
        // the product dialog's model: the listed one, else the catalogue's shaped like it
        editModel() {
            if (this.editFromSearch) return null
            const m = this.catModel
            if (this.model || !m) return this.model
            return { _id: null, brand: m.key, model: m.name, compatibleModel: m.name, aliases: [], codes: [], categoryId: m.cat || null }
        },
        // the picked model's items by classification (Zoho's order), its drafts
        // with the classification they will have
        groups() {
            if (!this.catModel && !this.sideGroup) return []
            const byKey = {}
            const list = []
            const groupOf = c => {
                const key = 'c:' + c
                if (!byKey[key]) {
                    byKey[key] = { key, label: CLASS_LABELS[c] || c, classification: c, items: [], drafts: [], order: CLASS_ORDER.indexOf(c) < 0 ? 99 : CLASS_ORDER.indexOf(c) }
                    list.push(byKey[key])
                }
                return byKey[key]
            }
            for (const it of this.items) groupOf(it.classification || '').items.push(it)
            for (const d of this.catModel ? this.draftsOf(this.catModel) : []) groupOf(this.draftClass(d)).drafts.push(d)
            list.sort((a, b) => a.order - b.order || a.label.localeCompare(b.label))
            const byName = (a, b) => (a.subClassification || '').localeCompare(b.subClassification || '') || a.name.localeCompare(b.name)
            list.forEach(g => g.items.sort(byName))
            return list
        },
        // a brand / series: its models — the series in the chips' order, newest first
        nodeModels() {
            const { type, brand, series } = this.sel
            if (!type) return []
            return this.catModels.filter(m => m.brand === brand && (type !== 'series' || m.series === series))
                .sort((x, y) => this.seriesRank(x) - this.seriesRank(y) || newestModelFirst(x.name, y.name))
        },
        seriesTiles() {
            return this.brandNode ? this.brandNode.series : []
        },
        // ── the layout (2026-12-23) ──
        // the crumbs: All brands › brand › series › model (or the search)
        crumbs() {
            const out = [{ label: this.$tp('All brands'), to: {} }]
            if (this.searching) return out.concat({ label: this.$tp('Search: {q}', { q: this.searchQ }) })
            const { brand, series } = this.sel
            if (brand) out.push({ label: brand, to: { brand } })
            if (brand && series) out.push({ label: this.seriesLabel(series), to: { brand, series } })
            if (this.sel.type === 'model') out.push({ label: this.catModel ? this.catModel.name : this.sel.model })
            if (this.sel.type === 'group') out.push({ label: this.sideGroup ? this.sideGroup.name : this.sel.group })
            return out
        },
        searching() {
            return !!this.searchQ
        },
        // each model's words (brand, series, name; a listed one's model, codes and other names)
        catTokens() {
            const map = new Map()
            for (const m of this.catModels) {
                const row = m.listingId ? this.rowById[m.listingId] : null
                map.set(m.id, tokensOf([m.brand, m.series === OTHER_MODELS ? '' : m.series, m.name, ...(row ? [row.model, ...(row.codes || []), ...(row.aliases || [])] : [])].join(' ')))
            }
            return map
        },
        // the search: the models with every word, newest first — a word no
        // model has ("screen" in "iphone 13 screen") is left out
        searchModels() {
            const all = tokensOf(this.searchQ)
            const words = all.filter(w => this.catModels.some(m => (this.catTokens.get(m.id) || []).some(t => tokenHit(t, w))))
            if (!words.length) return []
            return this.catModels.filter(m => this.modelHas(m, words)).sort((x, y) => newestModelFirst(x.name, y.name))
        },
        // the parts found: the models each one fits
        searchItemModels() {
            const byId = new Map(this.catModels.map(m => [m.id, m]))
            const out = {}
            for (const it of this.searchItems) out[it.itemId] = (it.compatibleModels || []).map(cm => byId.get(`${it.brand}|${cm}`.toLowerCase())).filter(Boolean)
            return out
        },
        brandNode() {
            return this.catalog.find(b => b.name === this.sel.brand) || null
        },
        // the brand's series by their place in the chips (most parts first)
        seriesOrder() {
            const out = {}
            this.seriesTiles.forEach((x, i) => { out[x.name] = i })
            return out
        },
        // a brand / series: its models after the filter
        shownModels() {
            const words = tokensOf(this.modelFilter)
            return words.length ? this.nodeModels.filter(m => this.modelHas(m, words)) : this.nodeModels
        },
        // a model: its codes and other names under the title
        modelSub() {
            const m = this.model
            if (!m) return ''
            const bits = []
            if (m.codes && m.codes.length) bits.push(m.codes.join(' / '))
            if (m.aliases && m.aliases.length) bits.push(`${this.$tp('also')}: ${m.aliases.join(', ')}`)
            return bits.join(' · ')
        },
        // the classification chip picked (null = All)
        pickedGroup() {
            return this.classPick === 'all' ? null : this.groups.find(g => g.key === this.classPick) || null
        },
        // the type chips: the Sub Classifications among the items shown
        subChips() {
            const pool = this.pickedGroup ? this.pickedGroup.items : this.items
            const counts = new Map()
            for (const it of pool) counts.set(it.subClassification || '', (counts.get(it.subClassification || '') || 0) + 1)
            const list = [...counts.entries()].filter(([v]) => v).map(([value, count]) => ({ value, label: value, count }))
                .sort((a, b) => a.label.localeCompare(b.label))
            if (list.length && counts.has('')) list.push({ value: NO_SUB, label: this.$tp('No type'), count: counts.get('') })
            return list
        },
        // the cards: the picked classification's items (the needed parts first), of the picked type
        shownItems() {
            const pool = this.pickedGroup ? this.pickedGroup.items : this.groups.flatMap(g => g.items)
            if (!this.subPick) return pool
            return pool.filter(it => (this.subPick === NO_SUB ? !it.subClassification : it.subClassification === this.subPick))
        },
        shownDrafts() {
            if (this.subPick) return []
            return this.pickedGroup ? this.pickedGroup.drafts : this.groups.flatMap(g => g.drafts)
        },
        // the "make one" card before the items: one of the picked classification
        leadCards() {
            const g = this.pickedGroup
            if (!this.catModel || !g || !this.canCreate || this.itemsLoading || this.subPick) return []
            if (!this.classificationValues.includes(g.classification)) return []
            return [{ key: 'cls:' + g.key, title: this.$tp('Create {part}', { part: this.$tp(g.label) }), sub: this.$tp('Another one for this model'), open: () => this.createFor(g.classification) }]
        },
        // …and after the items, any product (All)
        tailCards() {
            if (this.sideGroup && this.canCreate && !this.itemsLoading && !this.pickedGroup && !this.subPick) {
                return [{ key: 'other', title: this.$tp('Add product'), sub: this.$tp('Filed under {name}', { name: this.sideGroup.name }), open: () => this.openAddProduct() }]
            }
            if (!this.catModel || !this.canCreate || this.itemsLoading || this.pickedGroup || this.subPick) return []
            return [{ key: 'other', title: this.$tp('Add product'), sub: this.$tp('Any other product for this model'), open: () => this.createFor() }]
        },
        // the Device Series the item will get — from the picked models: a listed
        // model's (the server's rule, sent with the list), else the catalogue's
        createSeries() {
            const byModel = {}
            for (const r of this.rows) if (r.compatibleModel) byModel[r.compatibleModel.toLowerCase()] = r.deviceSeries
            const brand = String(this.createDeviceBrand || '').toLowerCase()
            for (const m of this.catModels) if (m.brand.toLowerCase() === brand && m.series !== OTHER_MODELS && !byModel[m.name.toLowerCase()]) byModel[m.name.toLowerCase()] = m.series
            const all = (this.createForm.compatibleModels || []).flatMap(m => String(byModel[String(m).toLowerCase()] || '').split(';').map(x => x.trim())).filter(Boolean)
            return [...new Set(all)].join('; ')
        },
        // the dialog's Device Brand, and the store category the item goes to
        createDeviceBrand() {
            if (this.createLoose) return this.createLoose.deviceBrand
            return this.createDefaults ? this.createDefaults.deviceBrand : ''
        },
        createCategoryId() {
            if (this.createLoose) return this.createForm.categoryId || ''
            return (this.createRow && this.createRow.categoryId) || ''
        },
        // the footer: what Create item will make ("SKU 22412 · 2 photos · 3 prices")
        createSummary() {
            const bits = []
            const sku = String(this.createForm.sku || '').trim()
            bits.push(sku ? this.$tp('SKU {sku}', { sku }) : (this.skuLoading ? this.$tp('Finding the next free SKU…') : this.$tp('No SKU yet')))
            if (this.variantMode) bits.push(this.$tp('{n} variant(s)', { n: this.namedVariants.length }))
            const photos = this.createFiles.length + (this.variantMode ? this.createVariants.reduce((n, c) => n + c.files.length, 0) : 0)
            if (photos) bits.push(this.$tp('{n} photo(s)', { n: photos }))
            const cost = Number(this.createForm.cost)
            if (cost > 0) bits.push(this.$tp('Cost {cost}', { cost: '$' + cost.toFixed(2) }))
            const prices = Object.values(this.createForm.prices || {}).filter(v => v != null && v !== '').length
            if (prices) bits.push(this.$tp('{n} price list(s)', { n: prices }))
            if (this.createLoose && this.createForm.categoryId) bits.push(this.categoryPath(this.createForm.categoryId))
            else if (this.createRow && this.createRow.categoryId) bits.push(this.createRow.categoryName || this.categoryPathOf(this.createRow))
            return bits.join(' · ')
        },
        // ── a product with variants ──
        // the variant rows with a name (the ones that become items)
        namedVariants() {
            return this.createVariants.filter(c => String(c.name || '').trim())
        },
        // ── any other product ──
        isOther() {
            return !!this.createPart && this.createPart.key === OTHER
        },
        classificationValues() {
            return this.classifications.map(c => c.value)
        },
        // the item's classification: the needed part's, or the one picked
        createClass() {
            if (!this.createPart) return { classification: '', subClassification: '' }
            if (!this.isOther) return { classification: this.createPart.classification, subClassification: this.createPart.subClassification }
            return { classification: this.createForm.classification || '', subClassification: String(this.createForm.subClassification || '').trim() }
        },
        // the picked classification's sub classifications in use, most used first
        subOptions() {
            const c = this.classifications.find(x => x.value === this.createForm.classification)
            return c ? c.subs.map(s => s.value) : []
        },
        // the item's classification's qualities (iMobile Listing → Qualities), or null
        qualityListed() {
            const list = this.createClass.classification && this.qualitiesByClass[this.createClass.classification]
            return list && list.length ? list : null
        },
        // the Quality dropdown: that list, else every quality in use
        qualityOptions() {
            return this.qualityListed || this.qualities.filter(Boolean)
        },
        // ── the pricing formula ──
        // which one prices the item: the part's own (from the server), or
        // the service-pack one when the quality / name says "Service Pack"
        priceFamily() {
            const family = this.isOther ? this.priceFamilies[this.createForm.classification] : this.createPart && this.createPart.priceFamily
            return priceFamilyOf({ quality: this.createForm.quality, name: this.createForm.name, family, ...this.createClass })
        },
        // the four lists for the typed cost (null without a cost)
        formulaPrices() {
            return formulaPricesFor(this.createForm.cost, this.priceFormulas[this.priceFamily])
        },
        // some list differs from the formula (or is blank)
        formulaOff() {
            return !!this.formulaPrices && PRICE_LISTS.some(p => this.offFormula(p.list))
        },
        // ── the store category ──
        categoryById() {
            return categoryIndex(this.categories)
        },
        // the categories that can be picked: shown on the store — a hidden
        // one is left out with everything under it
        pickableCategories() {
            return pickableOf(this.categories, this.categoryById)
        },
        // those as a tree for the picker (by the store's own order)
        categoryTree() {
            return categoryTreeOf(this.pickableCategories)
        },
        // may make store categories (the Categories page's right) — "Create a new one" in the link dialog
        canManageCategories() {
            return this.can('listing:category:manage')
        },
        // in the link dialog: a category with the model's own name, offered as a one-click pick
        linkSuggestion() {
            return this.linkRow ? this.suggestCategoryFor(this.linkRow) : ''
        },
        // ── the Add / Edit Model dialog ──
        modelBrand() {
            return this.brands.find(b => b.value === this.modelForm.brand) || {}
        },
        // the brand's series: this page's, then Zoho's Device Series (from the server)
        modelBrandSeries() {
            const list = this.modelBrand.series || []
            return this.modelForm.series && !list.includes(this.modelForm.series) ? [this.modelForm.series, ...list] : list
        },
        // the model as the dialog has it, shaped like a row (for the category suggestions)
        modelDraft() {
            const f = this.modelForm
            return { _id: f._id, brand: f.brand, series: f.series, model: f.model.trim(), codes: String(f.codes || '').split(',').map(s => s.trim()).filter(Boolean), aliases: [] }
        },
        modelCatSuggestion() {
            return this.modelDraft.model ? this.suggestCategoryFor(this.modelDraft) : ''
        },
        // the typed price lists against the tier order (advisory, as on Price
        // Monitoring: SVIP & Wholesale ≤ VIP ≤ Platinum; SVIP vs Wholesale free)
        priceWarnings() {
            return this.priceWarningsOf(this.createForm.prices, this.createForm.cost)
        },
        // the create dialog's Compatible Model picker: the brand's models on this
        // page and in the catalogue (a typed one not in it, first)
        modelOptions() {
            const key = this.createRow ? this.createRow.brand : this.createLoose ? this.createLoose.key : ''
            const seen = new Set()
            const list = (key ? this.modelOptionsOf(key) : []).concat(this.catalogModelsFor(this.createDeviceBrand, key))
                .filter(m => m && !seen.has(m.toLowerCase()) && seen.add(m.toLowerCase()))
                .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
            return [...(this.createForm.compatibleModels || []).filter(m => !seen.has(String(m).toLowerCase())), ...list]
        },
        // the create dialog's brand (its naming rule): a BRANDS key, else the Device Brand
        createBrand() {
            if (this.createRow) return this.createRow.brand
            return this.createLoose ? this.createLoose.key || this.createLoose.deviceBrand : ''
        },
        // what the product dialog needs from this page (no read of its own)
        editContext() {
            return {
                brand: this.editFromSearch ? '' : this.model ? this.model.brand : this.catModel ? this.catModel.key : this.brandNode ? this.brandNode.key : '',
                brands: this.brands, rows: this.rows, qualities: this.qualities, qualitiesByClass: this.qualitiesByClass, classifications: this.classifications,
                priceFamilies: this.priceFamilies, priceFormulas: this.priceFormulas, catalogModels: this.catalogModelsFor
            }
        }
    },
    watch: {
        // where you are is in the address: Back / Forward and links move the page
        // (and leave the search)
        '$route.query'() {
            if (this.$route.path !== this.ownPath) return
            if (this.searchQ || this.q) this.clearSearch()
            this.applyQuery()
        }
    },
    created() {
        this.ownPath = this.$route.path
        this.applyQuery()
        this.load()
    },
    beforeDestroy() {
        clearTimeout(this.searchTimer)
        clearTimeout(this.renameTimer)
        clearTimeout(this.renamePoll)
    },
    methods: {
        zohoLink,
        can(p) {
            return hasPermission(this.$store.getters.permissions, p)
        },
        // the server's own reason first ("SKU 8119 is already used in Zoho"),
        // not axios' "Request failed with status code 400"
        msg(e, fallback) {
            return (e && e.response && e.response.data && e.response.data.message) || (e && e.message) || fallback
        },
        partsOf(brand) {
            return ((this.brands.find(b => b.value === brand) || {}).parts) || []
        },
        brandLabel(brand) {
            return ((this.brands.find(b => b.value === brand) || {}).label) || brand || ''
        },
        // a model has every word (at the start of one of its words)
        modelHas(m, words) {
            const tokens = this.catTokens.get(m.id) || []
            return words.every(w => tokens.some(t => tokenHit(t, w)))
        },
        seriesRank(m) {
            const i = this.seriesOrder[m.series]
            return i == null ? 999 : i
        },
        seriesLabel(name) {
            return name === OTHER_MODELS ? this.$tp('Other models') : name
        },
        draftsOf(m) {
            return (m && this.draftsByCat[m.id]) || []
        },
        // a draft's classification: a needed part's, or the one picked
        draftClass(d) {
            if (d.part === OTHER) return d.classification || ''
            return (this.partsOf(d.brand).find(p => p.key === d.part) || {}).classification || ''
        },
        // a Device Brand's models in the catalogue (a BRANDS key: its series only — ASUS is Other › Asus)
        catalogModelsFor(deviceBrand, key) {
            const b = String(deviceBrand || '').toLowerCase()
            if (!b) return []
            return this.catModels.filter(m => m.brand.toLowerCase() === b && (!key || !m.key || m.key === key)).map(m => m.name)
        },
        modelsOfItem(it) {
            return this.searchItemModels[it.itemId] || []
        },
        groupNamed(key) {
            return this.sideGroups.find(g => g.key === key) || null
        },
        // ── Rename model (2026-12-23): the Compatible Model on its parts in Zoho ──
        openRename() {
            const m = this.catModel
            if (!m) return
            this.renameFrom = { brand: m.brand, model: m.name }
            this.renameTo = m.name
            this.renamePreview = null
            this.renameJob = null
            this.renameVisible = true
            this.loadRenamePreview()
            this.$nextTick(() => this.$refs.renameInput && this.$refs.renameInput.focus())
        },
        onRenameInput() {
            clearTimeout(this.renameTimer)
            this.renameTimer = setTimeout(() => this.loadRenamePreview(), 400)
        },
        async loadRenamePreview() {
            const seq = ++this.renameSeq
            const to = this.renameTo
            this.renameLoading = true
            try {
                const r = await renameModelPreview({ brand: this.renameFrom.brand, model: this.renameFrom.model, to })
                if (seq !== this.renameSeq) return
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.renamePreview = { ...r, to }
                // one at a time: a rename already running is shown instead
                if (r.running && !this.renameJob) { this.renameJob = r.running; this.pollRename() }
            } catch (e) {
                if (seq === this.renameSeq) this.$message.error(this.msg(e, this.$tp('Failed to load the parts')))
            } finally {
                if (seq === this.renameSeq) this.renameLoading = false
            }
        },
        async startRename() {
            if (!this.renameReady) return
            const { brand, model } = this.renameFrom
            const to = this.renameName
            try {
                await this.$confirm(this.$tp('Change the Compatible Model from {from} to {to} on {n} part(s) in Zoho?', { from: model, to, n: this.renamePreview.total }),
                    this.$tp('Rename model'), { type: 'warning', confirmButtonText: this.$tp('Rename'), cancelButtonText: this.$tp('Cancel') })
            } catch (e) { return }
            this.renameStarting = true
            try {
                const r = await startModelRename({ brand, model, to })
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.renameJob = r.job
                this.pollRename()
            } catch (e) {
                this.$message.error(this.msg(e, this.$tp('The rename did not start')))
                this.loadRenamePreview()
            } finally {
                this.renameStarting = false
            }
        },
        // the job's progress every 2 s while it runs (also with the dialog closed)
        pollRename() {
            clearTimeout(this.renamePoll)
            const job = this.renameJob
            if (!job || job.status !== 'running') return
            this.renamePoll = setTimeout(async () => {
                try {
                    const r = await getModelRename(job.id)
                    if (r && r.job && this.renameJob && this.renameJob.id === r.job.id) {
                        this.renameJob = r.job
                        if (r.job.status !== 'running') { this.renameFinished(r.job); return }
                    }
                } catch (e) { /* tried again on the next tick */ }
                this.pollRename()
            }, 2000)
        },
        async renameFinished(job) {
            const msg = this.$tp('{from} renamed to {to}: {n} part(s)', { from: job.from, to: job.to, n: job.done })
            this.$message({ type: job.failed || job.status !== 'done' ? 'warning' : 'success', message: msg })
            await this.load(true)
            // on the old name: go to the new one
            if (!this.renameVisible && this.sel.type === 'model' && this.sel.model.toLowerCase() === job.from.toLowerCase()) this.goRenamed(job)
        },
        openRenamed() {
            const job = this.renameJob
            this.renameVisible = false
            if (job) this.goRenamed(job)
        },
        goRenamed(job) {
            const m = this.catModels.find(x => x.brand.toLowerCase() === job.brand.toLowerCase() && x.name.toLowerCase() === job.to.toLowerCase())
            if (m) this.openRow(m)
            else this.go({ brand: job.brand })
        },
        onRenameClosed() {
            clearTimeout(this.renameTimer)
            if (!this.renameJob || this.renameJob.status !== 'running') {
                clearTimeout(this.renamePoll)
                this.renameJob = null
            }
        },
        // ── where you are (2026-12-23: the address, not a tree) ────
        // ?brand=&series=&model= (Device Brand, series, Compatible Model) → sel; a new model loads its items
        applyQuery() {
            const q = this.$route.query || {}
            const brand = String(q.brand || '')
            const series = brand ? String(q.series || '') : ''
            const model = brand ? String(q.model || '') : ''
            const group = brand ? '' : String(q.group || '')
            const type = model ? 'model' : series ? 'series' : brand ? 'brand' : group ? 'group' : ''
            const newModel = `${brand}|${model}|${group}` !== `${this.sel.brand}|${this.sel.model}|${this.sel.group}`
            const newBrand = brand !== this.sel.brand
            this.sel = { type, brand, series, model, group }
            if (newBrand) this.modelFilter = ''
            if (newModel) {
                this.items = []
                this.classPick = 'all'
                this.subPick = ''
                if (model || group) this.loadItems()
            }
        },
        // an address from before 2026-12-23 (?brand=<page brand>&model=<listing id>,
        // the page's own series) → the catalogue's
        fixOldQuery() {
            const q = this.$route.query || {}
            if (!q.brand || !this.catalog.length) return
            let brand = String(q.brand)
            let series = String(q.series || '')
            let model = String(q.model || '')
            let b = this.catalog.find(x => x.name === brand) || this.catalog.find(x => x.name.toLowerCase() === brand.toLowerCase())
            if (!b) {
                // a page brand that is a series of another Device Brand (ASUS = Other › Asus)
                for (const x of this.catalog) {
                    const hit = x.series.find(y => y.key === brand && y.key !== x.key)
                    if (hit) { b = x; series = hit.name; break }
                }
            }
            if (b) brand = b.name
            if (/^[a-f0-9]{24}$/.test(model)) {
                const m = this.catModels.find(x => x.listingId === model)
                if (m) { brand = m.brand; series = m.series; model = m.name } else model = ''
            }
            if (b && series && !b.series.some(x => x.name === series)) series = ''
            const query = { ...(brand ? { brand } : {}), ...(brand && series ? { series } : {}), ...(brand && model ? { model } : {}) }
            if (['brand', 'series', 'model'].every(k => String(q[k] || '') === String(query[k] || ''))) return
            this.$router.replace({ path: this.$route.path, query }).catch(() => {})
        },
        // go somewhere: { brand, series, model } or { group } (the search is left)
        go(to) {
            if (!to) return
            this.clearSearch()
            const query = {}
            if (to.brand) query.brand = to.brand
            if (to.brand && to.series) query.series = to.series
            if (to.brand && to.model) query.model = to.model
            if (!to.brand && to.group) query.group = to.group
            const now = this.$route.query || {}
            if (['brand', 'series', 'model', 'group'].every(k => String(now[k] || '') === String(query[k] || ''))) { this.applyQuery(); return }
            this.$router.push({ path: this.$route.path, query }).catch(() => {})
            window.scrollTo && window.scrollTo(0, 0)
        },
        // a catalogue model
        openRow(m) {
            this.go({ brand: m.brand, series: m.series, model: m.name })
        },
        pickClass(key) {
            this.classPick = key
            this.subPick = ''
        },
        // ── the search box ──
        onSearchInput() {
            clearTimeout(this.searchTimer)
            this.searchTimer = setTimeout(() => this.runSearch(), 300)
        },
        clearSearch() {
            clearTimeout(this.searchTimer)
            this.searchSeq++
            this.q = ''
            this.searchQ = ''
            this.searchItems = []
            this.searchMore = false
            this.searchLoading = false
        },
        async runSearch() {
            const q = String(this.q || '').replace(/\s+/g, ' ').trim()
            const seq = ++this.searchSeq
            this.searchQ = q
            if (q.length < 2) { this.searchItems = []; this.searchMore = false; this.searchLoading = false; return }
            this.searchLoading = true
            try {
                const r = await searchNewProducts(q)
                if (seq !== this.searchSeq) return
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.searchItems = r.items || []
                this.searchMore = !!r.more
            } catch (e) {
                if (seq === this.searchSeq) this.$message.error(this.msg(e, this.$tp('The search failed')))
            } finally {
                if (seq === this.searchSeq) this.searchLoading = false
            }
        },
        // ── loading ────────────────────────────────────────────────
        // this page's lists, and the brands and models (in parallel)
        async load(fresh) {
            this.loading = true
            this.catalogLoad = this.loadCatalog(fresh)
            try {
                const r = await listNewProducts({})
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.brands = r.brands || []
                this.qualities = r.qualities || []
                this.qualitiesByClass = r.qualitiesByClass || {}
                this.classifications = r.classifications || []
                this.priceFamilies = r.priceFamilies || {}
                if (r.placeholderRate != null) this.placeholderRate = r.placeholderRate
                this.priceFormulas = r.priceFormulas || {}
                this.rows = r.rows || []
                this.drafts = r.drafts || []
            } catch (e) {
                this.$message.error(this.msg(e, this.$tp('Failed to load the models')))
            }
            await this.catalogLoad
            this.loading = false
        },
        async loadCatalog(fresh) {
            try {
                const r = await newProductCatalog(fresh)
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.catalog = r.brands || []
                this.catalogCounts = r.counts || this.catalogCounts
                this.sideGroups = r.groups || []
                this.fixOldQuery()
            } catch (e) {
                this.$message.error(this.msg(e, this.$tp('Failed to load the models')))
            }
        },
        async loadItems() {
            if (this.sel.type !== 'model' && this.sel.type !== 'group') return
            const seq = ++this.itemsSeq
            this.itemsLoading = true
            try {
                // a listed model's items made here count before the register has them: its record id goes along
                if (!this.catalog.length && this.catalogLoad) await this.catalogLoad
                if (seq !== this.itemsSeq) return
                const m = this.catModel
                const r = await newProductCatalogItems(this.sel.type === 'group' ? { group: this.sel.group }
                    : { brand: this.sel.brand, model: m ? m.name : this.sel.model, listingId: (m && m.listingId) || '' })
                if (seq !== this.itemsSeq) return
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.items = r.items || []
            } catch (e) {
                if (seq === this.itemsSeq) this.$message.error(this.msg(e, this.$tp('Failed to load the parts')))
            } finally {
                if (seq === this.itemsSeq) this.itemsLoading = false
            }
        },
        async refresh() {
            await this.load(true)
            this.loadItems()
            if (this.searchQ) this.runSearch()
        },
        // The model part of a name for a Compatible Model list (./shared modelsNamePartFor)
        modelsNamePart(brand, models) {
            return modelsNamePartFor(this.brands, this.rows, brand, models)
        },
        // the models changed: the name follows (swapModelsInName) — the name it
        // had is kept for Undo — or a note says to change it by hand
        // (the create dialog's; the product dialog has its own)
        followModels(kind) {
            const form = this.createForm
            const st = this.nameFollow[kind]
            const part = this.modelsNamePart(this.createBrand, form.compatibleModels)
            if (!part) return
            // nothing typed yet (Add product with no model): the name starts from the models
            if (!String(form.name || '').trim()) { form.name = `${part} Compatible `; st.part = part; st.note = ''; return }
            const next = swapModelsInName(form.name, st.part, part)
            if (next == null) { st.note = 'manual'; return }
            if (next !== form.name) {
                if (st.undo == null) st.undo = form.name
                form.name = next
                st.note = 'updated'
            }
            st.part = part
        },
        // back to the name before the models changed it (with the quality tag as it is now)
        undoFollow(kind) {
            const form = this.createForm
            const st = this.nameFollow[kind]
            if (st.undo == null) return
            form.name = this.withQuality(st.undo, form.quality || '', this.appliedQuality)
            this.nameFollow[kind] = blankFollow()
        },
        // a brand's models on the page (their Compatible Model), sorted
        modelOptionsOf(brand) {
            return [...new Set(this.rows.filter(r => r.brand === brand).map(r => r.compatibleModel).filter(Boolean))]
                .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
        },
        // the typed price lists against the tier order (advisory, as on Price
        // Monitoring: SVIP & Wholesale ≤ VIP ≤ Platinum; SVIP vs Wholesale free)
        priceWarningsOf(prices, costValue) {
            return priceWarningsFor(prices, costValue, this.$tp.bind(this))
        },
        // ── Edit an existing item (2026-10-20): components/ProductEditDialog.vue ──
        openEdit(it) {
            this.editFromSearch = this.searching
            this.editItemId = String(it.itemId)
            this.editVisible = true
        },
        // open a listed model (after adding / editing one): the same one reloads its items
        selectModel(row) {
            const m = this.catModels.find(x => x.listingId === row._id)
            if (!m) { this.go({ brand: (this.brands.find(b => b.value === row.brand) || {}).deviceBrand || row.brand }); return }
            if (this.catModel && this.catModel.id === m.id) { this.loadItems(); return }
            this.openRow(m)
        },
        // ── Create a Zoho item ─────────────────────────────────────
        // Opens at once: the name, Zoho fields and price came with the list;
        // the next free SKU (a Zoho check) fills in on its own.
        openCreate(row, part) {
            const brand = this.brands.find(b => b.value === row.brand) || {}
            this.clearCreateFiles()
            this.clearVariants()
            this.variantMode = false
            this.createDraftId = null
            this.appliedQuality = ''
            this.createNarrow = window.innerWidth < 900
            this.createRow = row
            this.createLoose = null
            this.createPart = part
            this.createDefaults = { classification: part.classification, subClassification: part.subClassification, deviceBrand: brand.deviceBrand || row.brand }
            this.createForm = {
                name: (row.defaultNames || {})[part.key] || '',
                sku: '',
                quality: '',
                rate: this.placeholderRate,
                cost: undefined,
                compatibleModels: [row.compatibleModel].filter(Boolean),
                prices: blankPrices(),
                // any other product only
                classification: '',
                subClassification: '',
                categoryId: ''
            }
            this.lastAuto = null
            this.nameFollow.create = { ...blankFollow(), part: this.modelsNamePart(row.brand, this.createForm.compatibleModels) }
            this.createVisible = true
            this.loadNextSku()
        },
        // Add product on a model: a listed model with a store category makes it
        // as before (its name rules — the Screen / Battery template — and its
        // category); any other model in the dialog's loose form, the model and
        // the category its parts are in filled in.
        createFor(classification) {
            const m = this.catModel
            if (!m) return this.openAddProduct()
            const row = this.model
            if (row && row.categoryId && String(row.compatibleModel || '').toLowerCase() === m.name.toLowerCase()) {
                const part = classification && this.partsOf(row.brand).find(p => p.classification === classification && !p.subClassification)
                return part ? this.openCreate(row, part) : this.openCreateOther(row, classification)
            }
            this.openCreateLoose({ deviceBrand: m.brand, key: m.key || (row ? row.brand : ''), models: [m.name], classification, categoryId: m.cat })
        },
        // Add product not under a model: the brand (and series) you are in
        openAddProduct() {
            if (this.sideGroup) return this.openCreateLoose({ subClassification: this.sideGroup.name })
            const b = this.brandNode
            const x = b && this.sel.series ? b.series.find(y => y.name === this.sel.series) : null
            this.openCreateLoose({ deviceBrand: b ? b.name : '', key: x ? x.key : b ? b.key : '' })
        },
        // The create dialog for a product not under a listed model
        // (2026-12-23): the Device Brand, the models and the store category are
        // the dialog's; the classification is picked there as for any other product.
        openCreateLoose({ deviceBrand = '', key = '', models = [], classification = '', subClassification = '', categoryId = '' } = {}) {
            this.clearCreateFiles()
            this.clearVariants()
            this.variantMode = false
            this.createDraftId = null
            this.appliedQuality = ''
            this.createNarrow = window.innerWidth < 900
            this.createRow = null
            this.createLoose = { deviceBrand, key }
            this.createPart = otherPart()
            this.createDefaults = { classification: '', subClassification: '', deviceBrand }
            const lead = models.length ? this.modelsNamePart(key || deviceBrand, models) : ''
            this.createForm = {
                name: lead ? `${lead} Compatible ` : '',
                sku: '',
                quality: '',
                rate: this.placeholderRate,
                cost: undefined,
                compatibleModels: [...models],
                prices: blankPrices(),
                classification: this.classificationValues.includes(classification) ? classification : '',
                subClassification,
                categoryId: categoryId || ''
            }
            this.lastAuto = null
            this.nameFollow.create = { ...blankFollow(), part: lead }
            this.createVisible = true
            this.loadNextSku()
            this.ensureCategories()
        },
        // the categories for the picker; a suggested one that can't be picked (hidden) is cleared
        async ensureCategories() {
            if (!this.categories.length || Date.now() - this.categoriesAt > CATEGORIES_TTL) await this.loadCategories()
            const id = this.createLoose && this.createForm.categoryId
            if (id && this.categories.length && !this.pickableCategories.some(c => String(c.id) === String(id))) this.createForm.categoryId = ''
        },
        // another brand: its models are the list now (another brand's go)
        onLooseBrand(name) {
            const b = this.catalog.find(x => x.name === name)
            this.createLoose.key = b ? b.key : ''
            this.createDefaults = { ...(this.createDefaults || {}), deviceBrand: name }
            const mine = new Set(this.catalogModelsFor(name, '').map(m => m.toLowerCase()))
            this.createForm.compatibleModels = this.createForm.compatibleModels.filter(m => mine.has(String(m).toLowerCase()))
            this.followModels('create')
        },
        // Any other product for the model: the same dialog, the name started
        // ("MOTO G96 (XT…) Compatible "), the classification picked there —
        // given when opened from that classification's box.
        openCreateOther(row, classification) {
            this.openCreate(row, otherPart())
            this.createForm.classification = this.classificationValues.includes(classification) ? classification : ''
        },
        // a new other product: the cursor at the end of the name, to type what it is
        onCreateOpened() {
            if (!this.isOther || this.createDraftId) return
            const el = this.$refs.nameInput && this.$refs.nameInput.$refs.textarea
            if (!el) return
            el.focus()
            el.setSelectionRange(el.value.length, el.value.length)
        },
        classLabel(c) {
            return this.$tp(CLASS_LABELS[c] || c)
        },
        // another classification: its own sub classifications and qualities —
        // a sub or quality that isn't one of them is cleared; the prices
        // follow its formula unless changed by hand
        onClassification() {
            if (this.createForm.subClassification && !this.subOptions.includes(this.createForm.subClassification)) this.createForm.subClassification = ''
            if (this.createForm.quality && this.qualityListed && !this.qualityListed.includes(this.createForm.quality)) {
                this.createForm.quality = ''
                this.onQuality('')
            } else this.applyFormula(false)
        },
        // ── the pricing formula ──
        // a list that isn't the formula's price (blank counts)
        offFormula(list) {
            const v = this.createForm.prices[list]
            return v == null || v === '' || Math.abs(Number(v) - this.formulaPrices[list]) > 0.004
        },
        // Fill the four lists from the formula: always when asked (`force` —
        // the cost was typed, the button), otherwise only while no list was
        // changed by hand since the formula last filled them.
        applyFormula(force) {
            const f = this.formulaPrices
            if (!f) return
            const p = this.createForm.prices || {}
            const untouched = PRICE_LISTS.every(({ list }) => p[list] == null || p[list] === '' || (this.lastAuto && Number(p[list]) === this.lastAuto[list]))
            if (!force && !untouched) return
            this.createForm.prices = { ...f }
            this.lastAuto = { ...f }
        },
        onCost() {
            this.applyFormula(true)
        },
        // ── the store category ──
        async loadCategories(refresh) {
            if (this.categoriesLoading) return
            this.categoriesLoading = true
            try {
                const r = await newProductCategories(refresh)
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.categories = r.categories || []
                this.categoriesAt = Date.now()
            } catch (e) {
                this.$message.warning(this.msg(e, this.$tp('Could not read the categories from Zoho Commerce')))
            } finally {
                this.categoriesLoading = false
            }
        },
        // typing in the picker searches the whole path, any case
        categoryFilter,
        // The category named after a model: names compared without the brand
        // ("Motorola" / "MOTO"), case or punctuation — "MOTO G57" for Moto G57;
        // the model's own name before its other names (Moto X40 → Edge 40 Pro).
        // Several with that name: the one under the brand's branch, then the
        // one with products; still several → none.
        suggestCategoryFor(row) {
            if (!row || !this.categories.length) return ''
            const brand = this.brands.find(b => b.value === row.brand) || {}
            const words = [...new Set([row.brand, brand.deviceBrand, brand.label, ...(brand.words || []), ...(BRAND_SHORT[row.brand] || [])].filter(Boolean).map(w => String(w).toLowerCase()))]
                .sort((a, b) => b.length - a.length)
            const norm = s => {
                let x = ` ${String(s || '').toLowerCase()} `
                for (const w of words) x = x.split(w).join(' ')
                return x.replace(/[^a-z0-9]+/g, '')
            }
            // a category named for several models ("Razr Plus (2024) / Razr 50 Ultra") counts for each
            const keysOf = c => String(c.name || '').split('/').map(norm).filter(Boolean)
            const match = names => {
                const t = new Set(names.map(norm).filter(Boolean))
                return this.pickableCategories.filter(c => keysOf(c).some(k => t.has(k)))
            }
            // the model's own name first; its other names (China / US names) only when that finds none
            let hits = match([row.model, row.compatibleModel])
            if (!hits.length) hits = match(row.aliases || [])
            if (hits.length > 1) {
                const underBrand = hits.filter(c => {
                    for (let p = this.categoryById[c.parentId]; p; p = this.categoryById[p.parentId]) {
                        if (words.some(w => p.name.toLowerCase().includes(w))) return true
                    }
                    return false
                })
                if (underBrand.length) hits = underBrand
                if (hits.length > 1) hits = hits.filter(c => c.hasProducts)
            }
            return hits.length === 1 ? hits[0].id : ''
        },
        // a category's path ("MORE › MOTO › MOTO G Series › MOTO G96") from the list
        categoryPath(id) {
            return categoryPathIn(this.categoryById, id)
        },
        // a model's linked category as a path: the live list when it's here, else the one saved with the link
        categoryPathOf(row) {
            if (!row || !row.categoryId) return ''
            return (this.categoryById[row.categoryId] && this.categoryPath(row.categoryId)) || row.categoryPath || row.categoryName || row.categoryId
        },
        // ── Link a model to its store category (2026-10-16) ──
        // A new category's name in the tree's own style: Motorola's
        // "MOTO G96" / "Edge 70 Pro" / "ThinkPhone"; other brands the model.
        newCategoryName(row) {
            const m = String(row.model || '').trim()
            if (row.brand === 'Motorola') {
                if (/^(edge|thinkphone)\b/i.test(m)) return m
                return 'MOTO ' + m.replace(/^moto\s+/i, '')
            }
            // the other brands, the store's way: "Galaxy Z Fold 8", "Google Pixel 11", "iPhone 17 Pro", "Xiaomi …"
            const brand = this.brands.find(b => b.value === row.brand) || {}
            let short = m
            for (let again = true; again;) {
                again = false
                for (const w of brand.words || []) {
                    const rx = new RegExp(`^${w}\\s+`, 'i')
                    if (rx.test(short)) { short = short.replace(rx, ''); again = true }
                }
            }
            // a Realme / OnePlus under OPPO keeps its own name
            if (row.brand === 'OPPO' && /^(realme|oneplus)\b/i.test(short)) return short
            return (brand.categoryPrefix || '') + short
        },
        // where a new category goes: where the series' other models' categories
        // are, else the brand's, else beside the category with the model's name
        newCategoryParent(row) {
            const count = list => {
                const n = {}
                for (const r of list) {
                    const c = r.categoryId && this.categoryById[r.categoryId]
                    if (c) n[c.parentId] = (n[c.parentId] || 0) + 1
                }
                return Object.keys(n).sort((a, b) => n[b] - n[a])[0] || ''
            }
            const others = this.rows.filter(r => r._id !== row._id && r.brand === row.brand)
            const same = this.categoryById[this.suggestCategoryFor(row)]
            return count(others.filter(r => (r.series || 'Other') === (row.series || 'Other'))) || count(others) || (same ? same.parentId : '') || this.brandRootCategory(row.brand, row.series)
        },
        // For a brand's first models: its own branch at the top of the store
        // ("SAMSUNG", "GOOGLE", "Apple" …) — the folder there named for the
        // series when there is one ("Fold Series" → "Galaxy Z (Fold / Flip)",
        // "S Series" → "Galaxy S", "Reno Series" → "OPPO Reno").
        brandRootCategory(brandValue, series) {
            const brand = this.brands.find(b => b.value === brandValue) || {}
            const names = [brandValue, brand.label, brand.deviceBrand].filter(Boolean).map(s => String(s).toLowerCase())
            const top = this.pickableCategories.find(c => !this.categoryById[c.parentId] && names.includes(String(c.name || '').toLowerCase()))
            if (!top) return ''
            const word = String(series || '').toLowerCase().replace(/\bseries\b/g, ' ').trim().split(/\s+/)[0]
            // a folder (it has categories under it) — not a model's own category ("Google Pixel 11 Pro Fold")
            const isFolder = c => this.pickableCategories.some(k => k.parentId === c.id)
            const folder = word && this.pickableCategories.find(c => c.parentId === top.id && isFolder(c) && String(c.name || '').toLowerCase().split(/[^a-z0-9]+/).includes(word))
            return folder ? folder.id : top.id
        },
        async openLink(row) {
            if (!row) return
            this.linkRow = row
            this.linkForm = { mode: 'pick', categoryId: row.categoryId || '', name: this.newCategoryName(row), parentId: '' }
            this.createNarrow = window.innerWidth < 900
            this.linkVisible = true
            if (!this.categories.length || Date.now() - this.categoriesAt > CATEGORIES_TTL) await this.loadCategories()
            if (this.linkVisible && this.linkRow === row) this.linkForm.parentId = this.newCategoryParent(row)
        },
        // Link (or unlink) the model; "Create a new one" makes the category
        // first (visible, not in the site menu). The model's row takes the link.
        async saveLink(unlink) {
            const row = this.linkRow
            if (!row || this.linkSaving) return
            let categoryId = ''
            if (!unlink) {
                if (this.linkForm.mode === 'new') {
                    if (!(this.linkForm.name || '').trim()) { this.$message.warning(this.$tp('Enter the category name')); return }
                    if (!this.linkForm.parentId) { this.$message.warning(this.$tp('Pick the parent category')); return }
                } else if (!this.linkForm.categoryId) { this.$message.warning(this.$tp('Pick the category')); return }
            }
            this.linkSaving = true
            try {
                if (!unlink && this.linkForm.mode === 'new') {
                    const c = await createCategory({ name: this.linkForm.name.trim(), parentId: this.linkForm.parentId, visible: true, showInMenu: false })
                    if (!c || c.success === false || !c.category) throw new Error((c && c.message) || 'Failed')
                    categoryId = c.category.id
                    this.$message.success(this.$tp('{name} created', { name: c.category.name }))
                    await this.loadCategories(true)
                } else if (!unlink) categoryId = this.linkForm.categoryId
                const r = await updateNewProductModel(row._id, { categoryId })
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                const m = r.model || {}
                // the row everywhere on the page (tree, tiles, the open create dialog)
                for (const x of this.rows.filter(x => x._id === row._id).concat(row)) {
                    this.$set(x, 'categoryId', m.categoryId || null)
                    this.$set(x, 'categoryName', m.categoryName || null)
                    this.$set(x, 'categoryPath', m.categoryPath || null)
                }
                this.$message.success(unlink ? this.$tp('Unlinked') : this.$tp('{model} → {path}', { model: row.model, path: m.categoryPath || this.categoryPath(categoryId) }))
                this.linkVisible = false
            } catch (e) {
                this.$message.error(this.msg(e, this.$tp('Could not link the category')))
            } finally {
                this.linkSaving = false
            }
        },
        // what Create item needs (a draft can be saved without)
        checkCreate() {
            const warn = text => { this.$message.warning(this.$tp(text)); return false }
            if (!this.createForm.name || this.createForm.name.trim().length < 5) return warn('Enter the item name')
            if (this.createLoose && !this.createLoose.deviceBrand) return warn('Pick the brand')
            if (this.isOther) {
                if (!this.createForm.classification) return warn('Pick the classification')
                const loosePart = this.createLoose && this.nameFollow.create.part
                const start = String(this.createRow ? ((this.createRow.defaultNames || {})[OTHER] || '') : loosePart ? `${loosePart} Compatible` : '').trim().toLowerCase()
                if (start && this.createForm.name.trim().toLowerCase() === start) return warn('Type what the product is after the model')
                if (/[[\]]/.test(this.createForm.subClassification || '')) return warn('Sub classification can\'t contain [ or ]')
            }
            if (!/^\d{4,6}$/.test(String(this.createForm.sku || '').trim())) return warn('SKU must be a number')
            if (!this.createForm.compatibleModels.length) return warn('Pick every model this part fits')
            if (!this.createCategoryId) return warn(this.createLoose ? 'Pick the store category' : 'Link the model to a store category first')
            if (this.variantMode && !this.checkVariants()) return false
            return true
        },
        // a product with variants: two at least, each named once, no [ ]
        checkVariants() {
            const warn = (text, v) => { this.$message.warning(this.$tp(text, v)); return false }
            const unnamed = this.createVariants.find(c => !String(c.name || '').trim() && c.files.length)
            if (unnamed) return warn('Name every variant that has photos')
            const named = this.namedVariants
            if (named.length < 2) return warn('A product with variants needs two at least — or turn Variants off')
            const seen = new Set()
            for (const c of named) {
                const name = String(c.name).replace(/\s+/g, ' ').trim()
                if (/[[\]]/.test(name)) return warn('{variant}: a variant can\'t contain [ or ]', { variant: name })
                if (seen.has(name.toLowerCase())) return warn('{variant} is in the list twice', { variant: name })
                seen.add(name.toLowerCase())
                if (`${String(this.createForm.name || '').trim()} [${name}]`.length > 200) return warn('The name with [{variant}] is over 200 characters', { variant: name })
            }
            return true
        },
        // Variants on: two rows to fill in. Off: the rows go (asked first when filled in).
        async onVariantMode(on) {
            if (on) {
                this.variantMode = true
                if (!this.createVariants.length) this.createVariants = [blankVariant(), blankVariant()]
                return
            }
            const filled = this.createVariants.some(c => String(c.name || '').trim() || c.files.length)
            if (filled) {
                try {
                    await this.$confirm(this.$tp('Turn Variants off? The variants and their photos are taken out of the dialog.'), this.$tp('Variants'),
                        { type: 'warning', confirmButtonText: this.$tp('Turn off'), cancelButtonText: this.$tp('Keep') })
                } catch (e) { return }
            }
            this.clearVariants()
            this.variantMode = false
        },
        clearVariants() {
            for (const c of this.createVariants) {
                for (const f of c.files) { if (f.url && f.url.startsWith('blob:')) { try { URL.revokeObjectURL(f.url) } catch (e) { /* ignore */ } } }
            }
            this.createVariants = []
        },
        // every photo the dialog sends, in order: the product's, then each variant's
        // → [{ f, variant }] (variant "" = the product's own)
        createPhotoList() {
            const out = this.createFiles.map(f => ({ f, variant: '' }))
            if (this.variantMode) {
                for (const c of this.namedVariants) {
                    const variant = String(c.name).replace(/\s+/g, ' ').trim()
                    for (const f of c.files) out.push({ f, variant })
                }
            }
            return out
        },
        // a saved draft's variants and photos back into the dialog: the product's, and each variant's into its row
        placeDraftPhotos(d) {
            const asFile = im => ({ key: im.id, id: im.id, url: im.url, name: im.name })
            const rows = (d.variants || []).map(c => ({ ...blankVariant(), name: c.name }))
            const rowOf = name => rows.find(r => r.name.toLowerCase() === String(name || '').toLowerCase())
            const product = []
            for (const im of d.images || []) {
                const row = im.variant ? rowOf(im.variant) : null
                if (row) row.files.push(asFile(im))
                else product.push(asFile(im))
            }
            this.createFiles = product
            this.createVariants = rows
            this.variantMode = rows.length > 0
        },
        async loadNextSku() {
            const seq = ++this.skuSeq
            this.skuLoading = true
            try {
                const r = await nextNewProductSku()
                if (seq !== this.skuSeq) return
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                // a SKU typed in meanwhile stays
                if (!String(this.createForm.sku || '').trim()) this.createForm.sku = r.sku
            } catch (e) {
                if (seq === this.skuSeq) this.$message.warning(this.$tp('Could not find the next free SKU — type one in'))
            } finally {
                if (seq === this.skuSeq) this.skuLoading = false
            }
        },
        // The quality goes at the end of the name in brackets, the way the
        // team's items read ("… Compatible Battery [Original]"); picking
        // another one swaps it, clearing it takes it off. Only a trailing tag
        // that IS a quality is replaced, so typed wording stays.
        withQuality(name, quality, applied = this.appliedQuality) {
            // the list's qualities, and the one put on last (it may have been typed) — ./shared
            return withQualityTag(name, quality, applied, this.qualities)
        },
        onQuality(q) {
            this.createForm.name = this.withQuality(this.createForm.name, q || '')
            this.appliedQuality = q || ''
            // "Service Pack" prices with its own formula: follow it unless a list was changed by hand
            this.applyFormula(false)
        },
        // a screenshot pasted into the form goes to the picker (same checks)
        onCreatePaste(e) {
            const files = Array.from((e.clipboardData && e.clipboardData.files) || []).filter(x => /^image\//i.test(x.type))
            if (!files.length || !this.$refs.photoPicker) return
            e.preventDefault()
            this.$refs.photoPicker.add(files.map((raw, i) => raw.name && raw.name !== 'image.png'
                ? raw : new File([raw], `screenshot-${Date.now() + i}.png`, { type: raw.type })))
        },
        clearCreateFiles() {
            for (const x of this.createFiles) { if (x.url && x.url.startsWith('blob:')) { try { URL.revokeObjectURL(x.url) } catch (e) { /* ignore */ } } }
            this.createFiles = []
        },
        async submitCreate() {
            if ((!this.createRow && !this.createLoose) || !this.createPart) return
            if (this.createDraftId) return this.submitDraft()
            if (!this.checkCreate()) return
            this.creating = true
            try {
                const fields = this.createFields()
                // with photos: one multipart request (the item, then its photos);
                // with variants, each file's variant goes alongside ("" = the product's)
                const photos = this.createPhotoList().filter(x => x.f.file)
                let data = fields
                if (photos.length) {
                    data = new FormData()
                    Object.keys(fields).forEach(k => data.append(k, JSON_FIELDS.includes(k) ? JSON.stringify(fields[k]) : (fields[k] == null ? '' : fields[k])))
                    photos.forEach(x => data.append('images', x.f.file, x.f.file.name))
                    if (this.variantMode) data.append('photoVariants', JSON.stringify(photos.map(x => x.variant)))
                }
                const r = await createNewProductItem(data)
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.afterCreated(r)
            } catch (e) {
                this.$message.error(this.msg(e, this.$tp('Zoho did not create the item')))
            } finally {
                this.creating = false
            }
        },
        // After Zoho made the item (fresh or from a draft): say so, and what didn't make it.
        afterCreated(r) {
            if (r.group) return this.afterCreatedVariants(r)
            // the item exists either way; a photo that didn't make it is said so
            if (r.photos && r.photos.error) {
                this.$message.warning(this.$tp('{sku} created, but the photos did not upload: {error} — add them from Missing Images', { sku: r.item.sku, error: r.photos.error }))
            }
            const priceErrors = Object.keys((r.prices && r.prices.errors) || {})
            if (priceErrors.length) {
                const names = priceErrors.map(k => (PRICE_LISTS.find(p => p.list === k) || { label: k }).label).join(', ')
                this.$message.warning(this.$tp('{sku} created, but these prices did not save: {lists} — set them on Price Monitoring', { sku: r.item.sku, lists: names }))
            }
            if (r.category && r.category.error) {
                this.$message.warning(this.$tp('{sku} created, but the category did not save: {error} — file it on the Categories page', { sku: r.item.sku, error: r.category.error }))
            }
            const h = this.$createElement
            this.$notify({
                title: this.$tp('Created in Zoho'),
                message: h('span', [`${r.item.sku} · ${r.item.name}${r.countedFor > 1 ? ' · ' + this.$tp('counts for {n} models', { n: r.countedFor }) : ''} `, h('a', { attrs: { href: zohoLink(r.item.itemId), target: '_blank', rel: 'noopener' } }, this.$tp('Open in Zoho'))]),
                type: 'success', duration: 8000
            })
            this.createVisible = false
            this.refresh()
        },
        // A product with variants was made: the variants and their SKUs, and what didn't make it.
        afterCreatedVariants(r) {
            const g = r.group
            const problems = [...(r.problems || [])]
            if (r.photos && r.photos.error) problems.push(this.$tp('photos: {error}', { error: r.photos.error }))
            const priceErrors = Object.keys((r.prices && r.prices.errors) || {})
            if (priceErrors.length) problems.push(this.$tp('prices not saved: {lists}', { lists: priceErrors.map(k => (PRICE_LISTS.find(p => p.list === k) || { label: k }).label).join(', ') }))
            if (r.category && r.category.error) problems.push(this.$tp('category: {error}', { error: r.category.error }))
            if (problems.length) {
                this.$alert(this.$tp('{name} was created in {n} variants, but some of it did not save: {list}. Fix it from Listing → Edit, Missing Images or Price Monitoring.', { name: g.name, n: g.items.length, list: problems.join('; ') }),
                    this.$tp('Check the new product'), { type: 'warning' })
            }
            const h = this.$createElement
            this.$notify({
                title: this.$tp('Created in Zoho — {n} variants', { n: g.items.length }),
                message: h('div', [
                    h('div', `${g.name}${r.countedFor > 1 ? ' · ' + this.$tp('counts for {n} models', { n: r.countedFor }) : ''}`),
                    h('div', { style: 'margin-top:4px' }, g.items.map((it, i) => h('span', [i ? ' · ' : '', h('a', { attrs: { href: zohoLink(it.itemId), target: '_blank', rel: 'noopener' } }, it.sku)])))
                ]),
                type: 'success', duration: 10000
            })
            this.createVisible = false
            this.refresh()
        },
        // ── Drafts ─────────────────────────────────────────────────
        partLabel(d) {
            if (d.part === OTHER) {
                if (!d.classification) return this.$tp('Other product')
                return this.classLabel(d.classification) + (d.subClassification ? ' / ' + d.subClassification : '')
            }
            const p = this.partsOf(d.brand).find(x => x.key === d.part)
            return p ? this.$tp(p.label) : d.part
        },
        draftModelName(d) {
            const row = d.modelId ? this.rowById[d.modelId] : null
            if (row) return row.compatibleModel || row.model
            return (d.compatibleModels || []).join(' / ') || d.deviceBrand || ''
        },
        draftWhen(d) {
            const t = d.updatedAt ? new Date(d.updatedAt) : null
            const when = t && !isNaN(t) ? t.toLocaleString('en-AU', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : ''
            return d.updatedBy ? this.$tp('saved {when} by {who}', { when, who: d.updatedBy }) : this.$tp('saved {when}', { when })
        },
        // the dialog's fields as sent (the same for a draft and a create)
        createFields() {
            const loose = this.createLoose
            return {
                // a listed model; or none (2026-12-23): the brand and the store category picked
                ...(loose ? { modelId: '', brand: loose.key || '', deviceBrand: loose.deviceBrand, categoryId: this.createForm.categoryId || '' } : { modelId: this.createRow._id }),
                part: this.createPart.key,
                // one line in Zoho: a pasted line break becomes a space
                name: String(this.createForm.name || '').replace(/[\r\n]+/g, ' ').trim(), sku: String(this.createForm.sku || '').trim(),
                quality: this.createForm.quality || '', rate: this.createForm.rate,
                // the cost (Zoho's purchase price); a listed model's store category is its link (server side)
                cost: this.createForm.cost == null ? null : this.createForm.cost,
                compatibleModels: this.createForm.compatibleModels,
                // only the lists given
                prices: Object.fromEntries(Object.entries(this.createForm.prices || {}).filter(([, v]) => v != null && v !== '')),
                // any other product: the classification picked
                ...(this.isOther ? { classification: this.createClass.classification, subClassification: this.createClass.subClassification } : {}),
                // a product with variants: the named ones (each takes the product's prices)
                ...(this.variantMode ? { variants: this.namedVariants.map(c => ({ name: String(c.name).replace(/\s+/g, ' ').trim() })) } : {})
            }
        },
        // Save the dialog as a draft (new or the one open). The photos go as
        // an order list: saved ones by id, new files by their index.
        async saveDraft({ keepOpen = false } = {}) {
            if ((!this.createRow && !this.createLoose) || !this.createPart || this.draftSaving) return null
            if (this.variantMode && this.createVariants.some(c => !String(c.name || '').trim() && c.files.length)) {
                this.$message.warning(this.$tp('Name every variant that has photos'))
                return null
            }
            const fields = this.createFields()
            const data = new FormData()
            Object.keys(fields).forEach(k => data.append(k, JSON_FIELDS.includes(k) ? JSON.stringify(fields[k]) : (fields[k] == null ? '' : fields[k])))
            // the photos in order — the product's, then each variant's (named with it)
            const photos = this.createPhotoList()
            let n = 0
            const order = photos.map(x => ({ ...(x.f.file ? { new: n++ } : { id: x.f.id }), ...(x.variant ? { variant: x.variant } : {}) }))
            data.append('order', JSON.stringify(order))
            photos.filter(x => x.f.file).forEach(x => data.append('images', x.f.file, x.f.file.name))
            this.draftSaving = true
            try {
                const r = this.createDraftId ? await updateNewProductDraft(this.createDraftId, data) : await saveNewProductDraft(data)
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                const d = r.draft
                this.createDraftId = d._id
                // the photos are saved now: keep them as saved ones (each variant's in its row)
                this.clearCreateFiles()
                this.clearVariants()
                this.placeDraftPhotos(d)
                if (!keepOpen) {
                    this.$message.success(this.$tp('Draft saved — it is not in Zoho until you submit it'))
                    this.createVisible = false
                    this.load()
                }
                return d
            } catch (e) {
                this.$message.error(this.msg(e, this.$tp('Failed to save the draft')))
                return null
            } finally {
                this.draftSaving = false
            }
        },
        // Open a draft in the dialog.
        async openDraft(brief) {
            let d
            try {
                const r = await getNewProductDraft(brief._id)
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                d = r.draft
            } catch (e) {
                this.$message.error(this.msg(e, this.$tp('Could not open the draft')))
                this.load()
                return
            }
            // for a listed model, or made outside one (2026-12-23: the brand, models and category it was saved with)
            const row = d.modelId ? this.rowById[d.modelId] : null
            const part = d.part === OTHER ? otherPart() : row ? this.partsOf(row.brand).find(p => p.key === d.part) : null
            if ((d.modelId && !row) || !part) { this.$message.error(this.$tp('Could not open the draft')); return }
            if (row) this.openCreate(row, part)
            else this.openCreateLoose({ deviceBrand: d.deviceBrand || '', key: d.brand || '', models: d.compatibleModels || [], categoryId: d.categoryId || '' })
            this.createDraftId = d._id
            this.appliedQuality = d.quality || ''
            this.createForm = {
                name: d.name || (row ? (row.defaultNames || {})[part.key] || '' : ''),
                sku: d.sku || '',
                quality: d.quality || '',
                rate: d.rate != null ? d.rate : this.placeholderRate,
                cost: d.cost != null ? d.cost : undefined,
                compatibleModels: (d.compatibleModels && d.compatibleModels.length) ? d.compatibleModels : row ? [row.compatibleModel].filter(Boolean) : [],
                prices: { ...blankPrices(), ...(d.prices || {}) },
                classification: d.classification || '',
                subClassification: d.subClassification || '',
                categoryId: row ? '' : d.categoryId || ''
            }
            this.nameFollow.create = { ...blankFollow(), part: this.modelsNamePart(this.createBrand, this.createForm.compatibleModels) }
            // the saved prices stand; a quality change re-prices them only while they are the formula's
            this.lastAuto = this.formulaPrices && !this.formulaOff ? { ...this.formulaPrices } : null
            // the photos: the product's, and each variant's in its row (Variants on when the draft has any)
            this.placeDraftPhotos(d)
            // a SKU saved with the draft stands; none → the next free one, as for a new item
            if (d.sku) { this.skuSeq++; this.skuLoading = false } else this.loadNextSku()
        },
        // Submit a draft: save what the dialog has, then create from it.
        async submitDraft() {
            if (!this.checkCreate()) return
            const saved = await this.saveDraft({ keepOpen: true })
            if (!saved) return
            this.creating = true
            try {
                const r = await createNewProductItem({ ...this.createFields(), draftId: saved._id })
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.afterCreated(r)
            } catch (e) {
                this.$message.error(this.msg(e, this.$tp('Zoho did not create the item')))
                // the draft stays (saved just now) — it can be tried again
                this.load()
            } finally {
                this.creating = false
            }
        },
        async deleteDraft(d) {
            try {
                await this.$confirm(this.$tp('Delete the draft "{name}"? It is not in Zoho, so nothing there changes.', { name: d.name || this.$tp('(no name yet)') }),
                    this.$tp('Delete draft'), { type: 'warning', confirmButtonText: this.$tp('Delete'), cancelButtonText: this.$tp('Keep') })
            } catch (e) { return }
            try {
                const r = await deleteNewProductDraft(d._id)
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                if (this.createDraftId === d._id) this.createVisible = false
                this.$message.success(this.$tp('Draft deleted'))
                this.load()
            } catch (e) {
                this.$message.error(this.msg(e, this.$tp('Failed to delete the draft')))
            }
        },
        // ── Models ─────────────────────────────────────────────────
        async openModel(row) {
            this.modelForm = row
                ? { ...blankModelForm(), _id: row._id, brand: row.brand, series: row.series || '', model: row.model, pick: row.model, codes: (row.codes || []).join(', '), note: row.note || '', categoryId: row.categoryId || '', linkedId: row.categoryId || '' }
                : blankModelForm() // no brand picked for you (user 2026-10-19)
            this.createNarrow = window.innerWidth < 900
            this.zohoModels = []
            this.modelVisible = true
            this.loadModelOptions()
            if (!this.categories.length || Date.now() - this.categoriesAt > CATEGORIES_TTL) await this.loadCategories()
        },
        // the Model list for the dialog's brand + series (none until a series is picked)
        async loadModelOptions() {
            const { brand, series } = this.modelForm
            const seq = ++this.zohoModelsSeq
            if (!brand || !String(series || '').trim()) { this.zohoModels = []; this.zohoModelsLoading = false; return }
            this.zohoModelsLoading = true
            try {
                const r = await newProductModelOptions(brand, series)
                if (seq !== this.zohoModelsSeq) return
                this.zohoModels = (r && r.options) || []
            } catch (e) {
                if (seq === this.zohoModelsSeq) this.zohoModels = []
            } finally {
                if (seq === this.zohoModelsSeq) this.zohoModelsLoading = false
            }
        },
        // A model from the list brings its codes and Zoho's own Compatible
        // Model (its parts then count at once); a typed name that is one of
        // the list's ("Z Fold 8") is taken as that one; anything else is new.
        onModelPick(v) {
            const f = this.modelForm
            const typed = String(v || '').trim()
            const o = this.zohoModels.find(x => x.compatibleModel === v) ||
                (typed ? this.zohoModels.find(x => looseName(x.model) === looseName(typed) || looseName(x.compatibleModel) === looseName(typed)) : null)
            if (o) {
                f.pick = o.compatibleModel
                f.model = o.model
                f.codes = o.codes.join(', ')
                f.cm = o.compatibleModel
                // its parts are filed under a store category already: link the model there too
                f.partsCategory = o.category ? { ...o.category, total: o.items } : null
                if (o.category) { f.catMode = 'pick'; f.categoryId = o.category.id }
            } else {
                // a new name: the codes a pick filled in were that model's
                if (f.cm) f.codes = ''
                f.model = typed
                f.cm = ''
                f.partsCategory = null
            }
            this.refreshModelCat()
        },
        // the category picked above is not the one the model's parts are in
        partsElsewhere() {
            const f = this.modelForm
            return !!f.partsCategory && (f.catMode === 'new' || f.categoryId !== f.partsCategory.id)
        },
        partsCategoryPath() {
            const c = this.modelForm.partsCategory
            return c ? (this.categoryById[c.id] ? this.categoryPath(c.id) : c.name) : ''
        },
        // the suggestions follow the typed model / brand / series until changed by hand
        refreshModelCat() {
            const f = this.modelForm
            if (f.catMode !== 'new') return
            if (!f.catNameTouched) f.catName = this.modelDraft.model ? this.newCategoryName(this.modelDraft) : ''
            if (!f.catParentTouched) f.catParentId = this.newCategoryParent(this.modelDraft)
        },
        // another series / brand: its own Model list (a model picked from the old one is let go)
        onModelSeries() {
            if (this.modelForm.cm) { this.modelForm.pick = ''; this.modelForm.model = ''; this.modelForm.codes = ''; this.modelForm.cm = ''; this.modelForm.partsCategory = null }
            this.loadModelOptions()
            this.refreshModelCat()
        },
        onModelBrand() {
            // another brand's series list
            if (this.modelForm.series && !(this.modelBrand.series || []).includes(this.modelForm.series)) this.modelForm.series = ''
            this.onModelSeries()
        },
        onModelCatMode(mode) {
            if (mode === 'new') this.refreshModelCat()
        },
        async submitModel() {
            const f = this.modelForm
            const warn = text => { this.$message.warning(this.$tp(text)); return false }
            if (!f.brand) return warn('Pick the brand')
            if (!String(f.series || '').trim()) return warn('Pick the series')
            if (!f.model.trim()) return warn('Enter the model')
            // a new model is linked at once (items can only be created once it is)
            if (f.catMode === 'new') {
                if (!f.catName.trim()) return warn('Enter the category name')
                if (!f.catParentId) return warn('Pick the parent category')
            } else if (!f._id && !f.categoryId) return warn('Pick the store category')
            this.modelSaving = true
            try {
                let categoryId = f.categoryId || ''
                if (f.catMode === 'new') {
                    const c = await createCategory({ name: f.catName.trim(), parentId: f.catParentId, visible: true, showInMenu: false })
                    if (!c || c.success === false || !c.category) throw new Error((c && c.message) || 'Failed')
                    categoryId = c.category.id
                    this.$message.success(this.$tp('{name} created', { name: c.category.name }))
                    this.loadCategories(true)
                }
                const data = { brand: f.brand, series: f.series.trim(), model: f.model.trim(), codes: f.codes, note: f.note }
                // picked from Zoho's list: its own Compatible Model, so the parts it has count straight away
                if (f.cm) data.compatibleModel = f.cm
                // an edit sends the category only when it changed (clearing it is the link dialog's Unlink)
                if (!f._id || (categoryId && categoryId !== f.linkedId)) data.categoryId = categoryId
                const r = f._id ? await updateNewProductModel(f._id, data) : await addNewProductModel(data)
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                // a category made here is kept in the form, so a retry after an error links it rather than making another
                if (f.catMode === 'new') { f.catMode = 'pick'; f.categoryId = categoryId }
                this.$message.success(this.$tp('Saved'))
                this.modelVisible = false
                // a new model opens; an edited one keeps its place (its series may have moved)
                if (!this.modelForm._id && r.model) {
                    await this.load()
                    const row = this.rows.find(x => x._id === r.model._id)
                    if (row) this.selectModel(row)
                } else {
                    await this.load()
                    if (this.model) this.selectModel(this.model)
                }
            } catch (e) {
                this.$message.error(this.msg(e, this.$tp('Failed to save the model')))
            } finally {
                this.modelSaving = false
            }
        }
    }
}
</script>

<style lang="scss" scoped>
@import './productDialog.scss';

/* the page: one white card, laid out like the Listing Widget (2026-12-23) */
.spn-page { padding: 12px 16px 24px; background: #f5f7fa; min-height: calc(100vh - 84px); }
.lw-card { background: #fff; border: 1px solid #ebeef5; border-radius: 12px; padding: 16px 20px 20px; }
.lw-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 10px;
    .el-button + .el-button { margin-left: 0; } }
.lw-title { flex: 1 1 auto; margin: 0; font-size: 20px; font-weight: 700; color: #1f2937; }
.lw-search { position: relative; flex: 0 1 360px; min-width: 220px;
    input { width: 100%; height: 36px; border: 1px solid #dcdfe6; border-radius: 10px; padding: 0 34px 0 36px; font: inherit; font-size: 13px; color: #303133; background: #fff; outline: none;
        &:focus { border-color: #409eff; box-shadow: 0 0 0 3px rgba(64, 158, 255, .15); }
        &::-webkit-search-cancel-button { display: none; } } }
.lw-search-ico { position: absolute; left: 12px; top: 10px; font-size: 15px; color: #909399; }
.lw-search-clear { position: absolute; right: 4px; top: 4px; width: 28px; height: 28px; border: 0; border-radius: 6px; background: none; color: #909399; cursor: pointer;
    &:hover { background: #f5f7fa; color: #303133; } }
.lw-crumbs { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; min-height: 20px; margin-bottom: 12px; font-size: 13px; color: #909399;
    button { border: 0; background: none; padding: 0; font: inherit; color: #409eff; cursor: pointer; &:hover { text-decoration: underline; } } }
.lw-sep { opacity: .6; }
.lw-here { color: #303133; font-weight: 600; }
.lw-body { min-height: 240px; }
.lw-grid { display: grid; gap: 10px; }
/* all brands */
.lw-tiles { grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); }
.lw-tile { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; padding: 14px; border: 1px solid #e5e7eb; border-radius: 12px; background: #fff;
    text-align: left; font: inherit; color: inherit; cursor: pointer; transition: border-color .15s, box-shadow .15s;
    &:hover { border-color: #409eff; box-shadow: 0 2px 10px rgba(0, 0, 0, .06); }
    .n { font-size: 15px; font-weight: 700; color: #1f2937; }
    .c { font-size: 12px; color: #6b7280; } }
.lw-tile-icon { margin-bottom: 6px; }
/* a side group (阿姨): a folder badge the size of a brand one */
.lw-group-icon { display: inline-flex; align-items: center; justify-content: center; width: 22px; height: 22px; border-radius: 6px; background: #fdf6ec; color: #e6a23c; font-size: 14px;
    &.is-big { width: 28px; height: 28px; font-size: 17px; } }
.lw-tile-group { border-style: dashed; }
/* chips (series, classifications, types) */
.lw-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 12px; }
.lw-chip { border: 1px solid #e5e7eb; border-radius: 999px; background: #fff; padding: 6px 12px; font: inherit; font-size: 13px; line-height: 1.2; color: #303133; white-space: nowrap; cursor: pointer;
    &:hover { border-color: #409eff; }
    &[aria-pressed='true'] { background: #409eff; border-color: #409eff; color: #fff; }
    .k { margin-left: 4px; font-size: 12px; opacity: .7; }
    i { margin-right: 3px; } }
.lw-small .lw-chip { padding: 4px 10px; font-size: 12px; }
/* a brand / series: the filter bar and the model tiles */
.lw-bar { display: flex; align-items: center; flex-wrap: wrap; gap: 12px; margin-bottom: 12px; }
.lw-filter { width: 240px; max-width: 100%; height: 32px; border: 1px solid #dcdfe6; border-radius: 8px; padding: 0 10px; font: inherit; font-size: 13px; outline: none;
    &:focus { border-color: #409eff; } }
.lw-summary { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; font-size: 12px; color: #606266; }
.lw-dot { color: #c0c4cc; }
.lw-models { grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); }
.lw-model { display: flex; flex-direction: column; align-items: flex-start; gap: 3px; min-width: 0; padding: 10px 12px; border: 1px solid #e5e7eb; border-radius: 10px; background: #fff;
    text-align: left; font: inherit; color: inherit; cursor: pointer; transition: border-color .15s, box-shadow .15s;
    &:hover { border-color: #409eff; box-shadow: 0 2px 8px rgba(0, 0, 0, .05); }
    .n { font-size: 14px; font-weight: 600; line-height: 1.3; color: #1f2937; }
    .c { max-width: 100%; font-size: 11px; color: #6b7280; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } }
.lw-model-brand { font-size: 11px; color: #909399; }
.lw-model-foot { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; margin-top: 2px; }
/* a model: its head and the part cards */
.lw-mhead { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; margin-bottom: 8px;
    .el-button + .el-button { margin-left: 0; } }
.lw-mhead-text { flex: 1 1 260px; min-width: 0; }
.lw-mtitle { font-size: 18px; font-weight: 700; line-height: 1.3; color: #1f2937; }
.lw-count { margin-left: 8px; font-size: 12px; font-weight: 400; color: #909399; }
.lw-rename { margin-left: 8px; padding: 0; font-weight: 400; vertical-align: 2px; }
/* the Rename model dialog */
.rn-line { margin-bottom: 10px; font-size: 14px; color: #303133; }
.rn-gap { margin-top: 10px; }
.rn-what { min-height: 60px; font-size: 13px; color: #303133; > div + div { margin-top: 4px; } }
.rn-warn { color: #e6a23c; }
.rn-bad { color: #f56c6c; }
.rn-counts { margin: 8px 0 4px; font-size: 13px; }
.rn-list { margin-top: 10px; max-height: 300px; overflow: auto; border: 1px solid #ebeef5; border-radius: 8px; }
.rn-row { display: flex; align-items: center; gap: 10px; padding: 6px 10px; font-size: 12px; border-top: 1px solid #f2f3f5;
    &:first-child { border-top: 0; } }
.rn-sku { flex: 0 0 auto; min-width: 64px; color: #606266; font-variant-numeric: tabular-nums; }
.rn-name { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #303133; }
.rn-why { flex: 0 0 auto; color: #909399; }
.lw-msub { font-size: 12px; color: #909399; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.lw-cards { grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); min-height: 80px; }
.lw-pcard { display: flex; flex-direction: column; overflow: hidden; padding: 0; border: 1px solid #e5e7eb; border-radius: 12px; background: #fff;
    text-align: left; font: inherit; color: inherit; transition: border-color .15s, box-shadow .15s;
    &.is-click { cursor: pointer; &:hover { border-color: #409eff; box-shadow: 0 4px 14px rgba(0, 0, 0, .08); } }
    &:focus-visible { outline: 2px solid #409eff; outline-offset: 2px; }
    &.is-archived { opacity: .7; } }
.lw-pic { display: flex; align-items: center; justify-content: center; aspect-ratio: 1 / 1; overflow: hidden; background: #f3f4f6;
    img { display: block; width: 100%; height: 100%; object-fit: contain; background: #fff; }
    i { font-size: 40px; color: #c4c9d1; } }
.lw-info { flex: 1; display: flex; flex-direction: column; gap: 6px; padding: 10px 12px 12px; }
.lw-name { font-size: 13px; font-weight: 600; line-height: 1.4; color: #1f2937; overflow-wrap: anywhere; }
.lw-meta { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 6px; margin-top: auto; font-size: 11px; color: #6b7280; }
.lw-sku { color: #606266; text-decoration: none; font-variant-numeric: tabular-nums; &:hover { color: #409eff; text-decoration: underline; } }
.lw-tag { padding: 1px 6px; border-radius: 4px; background: #f3f4f6; color: #303133;
    &.is-new { background: #f0f9eb; color: #529b2e; }
    &.is-arch { background: #f4f4f5; color: #909399; } }
.lw-fits { color: #909399; cursor: default; }
.lw-view { margin-left: auto; font-weight: 600; color: #409eff; white-space: nowrap; }
.lw-fitlinks { display: flex; flex-wrap: wrap; gap: 4px;
    button { padding: 0 7px; border: 1px solid #d9ecff; border-radius: 10px; background: #ecf5ff; font: inherit; font-size: 11px; line-height: 18px; color: #409eff; cursor: pointer;
        &:hover { border-color: #409eff; } } }
/* "make one" cards and drafts */
.lw-make { border: 1px dashed #a0cfff; background: #f8fbff; cursor: pointer;
    .lw-pic { background: transparent; i { font-size: 34px; color: #409eff; } }
    &:hover { border-color: #409eff; background: #ecf5ff; } }
.lw-draft { border-style: dashed; border-color: #a0cfff; background: #f8fbff; .lw-pic i { color: #a0cfff; } }
.lw-dim { font-size: 11px; line-height: 1.4; color: #909399; }
.lw-section { margin: 14px 0 8px; font-size: 13px; font-weight: 600; color: #6b7280; &:first-child { margin-top: 0; } }
.lw-msg { padding: 40px 16px; text-align: center; font-size: 13px; color: #909399;
    &.is-small { padding: 14px 8px; }
    .el-button { margin-top: 10px; } }
/* drafts */
.spn-draft-tag { display: inline-block; padding: 0 7px; border-radius: 10px; font-size: 11px; font-weight: normal; color: #409eff; background: #ecf5ff; border: 1px dashed #a0cfff; vertical-align: middle; }
.spn-dl-n { margin-left: 2px; color: #409eff; }
.spn-dl-del { color: #c0c4cc; &:hover, &:focus { color: #f56c6c; } }
.spn-note { font-size: 12px; color: #e6a23c; margin-bottom: 8px; }
.spn-dim { font-size: 11px; color: #909399; line-height: 1.4; }
/* dialogs */
.spn-dlg-head { font-size: 15px; font-weight: 600; color: #303133; i { color: #409eff; margin-right: 4px; } }
.spn-req { color: #f56c6c; font-weight: normal; }
.spn-cat-warn { margin-top: 4px; font-size: 12px; line-height: 1.5; color: #b88230; i { color: #e6a23c; } .el-button { padding: 0; } }
/* the model's linked store category (2026-10-16): on the model, its tile, the create dialog */
.spn-cat-path { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #303133; }
.spn-catline { display: flex; align-items: center; gap: 6px; margin-bottom: 8px; font-size: 12px; color: #606266;
    i { color: #409eff; } .el-button { padding: 0; } }
.spn-catline-label { white-space: nowrap; }
.spn-tile-cat { font-size: 11px; color: #909399; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    i { color: #409eff; } &.is-unlinked { color: #e6a23c; i { color: #e6a23c; } } }
.spn-cat-linked { display: flex; align-items: center; gap: 6px; padding: 0 10px; min-height: 32px; border: 1px solid #dcdfe6; border-radius: 7px; background: #f5f7fa; font-size: 13px;
    i { color: #409eff; } .spn-cat-path { flex: 1; } }
.spn-cat-unlinked { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 6px; padding: 6px 10px; border: 1px dashed #f5c36b; border-radius: 7px; background: #fdf6ec; font-size: 12px; color: #b26b00; }
.spn-link-text { margin-bottom: 10px; font-size: 13px; color: #606266; }
.spn-link-mode { margin-bottom: 12px; }
.spn-link-new ::v-deep .el-form-item { margin-bottom: 10px; }
.spn-cfoot { display: flex; align-items: center; gap: 8px; }
.spn-cfoot-sum { flex: 1; min-width: 0; text-align: left; font-size: 12px; color: #909399; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.spn-cfoot .el-button + .el-button { margin-left: 0; }

@media (max-width: 767px) {
    .spn-page { padding: 8px; }
    .lw-card { padding: 12px; }
    .lw-search { flex: 1 1 100%; }
    .lw-tiles, .lw-models, .lw-cards { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .lw-scroll { flex-wrap: nowrap; overflow-x: auto; padding-bottom: 4px; }
}
</style>

<style lang="scss">
/* the drafts list (a popover, appended to <body>) */
.spn-drafts-pop { padding: 10px 0 6px !important;
    .spn-dl-title { padding: 0 14px 8px; font-size: 13px; font-weight: 600; color: #303133; border-bottom: 1px solid #ebeef5; }
    .spn-dim { font-size: 11px; font-weight: normal; color: #909399; }
    .spn-dl { max-height: 360px; overflow: auto; }
    .spn-dl-row { display: flex; align-items: center; gap: 10px; padding: 8px 14px; cursor: pointer; border-bottom: 1px solid #f2f3f5; &:hover { background: #f5f7fa; } &:last-child { border-bottom: 0; } }
    .spn-dl-thumb { width: 36px; height: 36px; flex-shrink: 0; border-radius: 4px; background: #f5f7fa; display: flex; align-items: center; justify-content: center; overflow: hidden;
        img { max-width: 100%; max-height: 100%; object-fit: contain; } i { color: #c0c4cc; } }
    .spn-dl-main { flex: 1; min-width: 0; }
    .spn-dl-name { font-size: 12px; color: #303133; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .spn-dl-del { color: #c0c4cc; &:hover { color: #f56c6c; } } }
/* Add Model's Model list (appended to <body>): the code dimmed, the part count on the right */
.spn-model-pop {
    .spn-dim { font-size: 12px; color: #909399; }
    .spn-opt-meta { float: right; margin-left: 16px; font-size: 12px; color: #909399; } }
</style>
