<template>
    <div class="spp-page">
        <!-- Category tree: every line files under one purchase category; the
             count is the lines still to arrive. -->
        <!-- 空运 / 海运: one open at a time (user ask 2026-10-16); the open one is
             remembered, since the tree is rebuilt whenever the counts reload -->
        <tree-panel v-show="!isMobile" ref="treeRef" :tree-data="treeData" :title="$tp('Purchase Orders')" title-icon-class="el-icon-box"
            node-key="id" accordion :default-expanded-keys="expandedKeys" :show-search="false" @node-click="onNodeClick"
            @node-expand="onTreeExpand" @collapsed-change="onTreeToggle">
            <!-- New Product and Special Order are their own lists, pinned above
                 the tree (like Stock Monitoring's Dashboard / 海运) and kept out
                 of the tree and of 空运 / 海运. The count is the pending lines. -->
            <template #top>
                <div v-for="p in PINNED" :key="p.category" :class="['spp-pin', { on: !searching && activeCategory === p.category }]" @click="openPin(p.category)">
                    <i :class="p.icon" /> <span class="spp-pin-label">{{ catLabel(p.category) }}</span>
                    <span :class="['spp-node-count', { 'is-zero': !pendingOf(p.category) }]" :title="$tp('Pending')">{{ pendingOf(p.category) }}</span>
                </div>
            </template>
            <template #node="{ data }">
                <span class="spp-node">
                    <i :class="data.id === 'root' ? 'el-icon-position' : data.id === 'sea' ? 'el-icon-ship' : 'el-icon-document'" class="spp-node-icon" />
                    <span class="spp-node-label" :title="data.label">{{ data.label }}</span>
                    <span v-if="data.count != null" :class="['spp-node-count', { 'is-zero': !data.count }]" :title="$tp('Pending')">{{ data.count }}</span>
                </span>
            </template>
        </tree-panel>

        <div class="spp-main">
            <div class="spp-topbar">
                <!-- Open lines by default (Received / Cancelled cards show the rest);
                     Zoho items are added here with Add Item (or from the Stock
                     Monitoring dashboard), a product not in Zoho yet with Order
                     New Product. Order
                     batches and shipment batches are made on their own pages
                     (the buttons left this bar on 2026-10-06). -->
                <!-- New Product / Special Order: the table by default (user 2026-10-06, while the
                     board is being rethought); Board is a switch for this visit only -->
                <el-radio-group v-if="isPinned && !searching" v-model="pinView" size="small" class="spp-view" @change="onPinView">
                    <el-radio-button label="board" :title="$tp('Board')"><i class="el-icon-s-grid" /><span v-if="!isMobile"> {{ $tp('Board') }}</span></el-radio-button>
                    <el-radio-button label="table" :title="$tp('Table')"><i :class="isMobile ? 'el-icon-s-order' : 'el-icon-tickets'" /><span v-if="!isMobile"> {{ $tp('Table') }}</span></el-radio-button>
                </el-radio-group>
                <!-- Add Item: Zoho items as Pending lines (not on the two pinned lists).
                     The parts supplier may add lines too, but not Special Orders. -->
                <el-button v-if="canAdd && (!isPinned || activeCategory === 'Warranty')" type="primary" size="small" icon="el-icon-plus" @click="addVisible = true">{{ $tp('Add Item') }}</el-button>
                <el-button v-if="canAdd && (activeCategory !== 'Special Order' || canSpecial) && activeCategory !== 'Warranty'" type="primary" size="small" :plain="!isPinned" :icon="isPinned ? 'el-icon-plus' : 'el-icon-circle-plus-outline'"
                    @click="openNewProduct">{{ $tp(activeCategory === 'Special Order' ? 'New Special Order' : (isMobile && !isPinned ? 'New Product' : 'Order New Product')) }}</el-button>
                <!-- ticked lines' labels in one PDF (user ask 2026-11-04); ticks survive a page
                     or list change, so lines from several lists print together -->
                <template v-if="selected.length && !boardMode && !isMobile">
                    <el-button size="small" type="primary" plain icon="el-icon-printer" :loading="labelBusy" @click="printSelectedLabels">{{ $tp('Print labels ({n})', { n: selected.length }) }}</el-button>
                    <el-button size="small" icon="el-icon-close" :title="$tp('Clear selection')" @click="clearSelected">{{ compact ? '' : $tp('Clear selection') }}</el-button>
                </template>
                <el-button size="small" icon="el-icon-download" :loading="exporting" :title="$tp('Export')" @click="exportList">{{ compact ? '' : $tp('Export') }}</el-button>
                <el-button size="small" icon="el-icon-refresh" :loading="loading" :title="$tp('Refresh')" @click="load">{{ compact ? '' : $tp('Refresh') }}</el-button>
            </div>

            <!-- phone: the tree is hidden, the lists are a strip (pending counts):
                 the pinned lists, then 空运 and its tabs, then 海运 and its tabs -->
            <div v-if="isMobile" ref="mlists" class="spp-mlists">
                <span v-for="p in PINNED" :key="p.category" :class="['spp-mchip', 'is-pin', { on: !searching && activeCategory === p.category }]" @click="pickList(p.category)">
                    <i :class="p.icon" />{{ catLabel(p.category) }}<b v-if="pendingOf(p.category)">{{ pendingOf(p.category) }}</b></span>
                <template v-for="root in treeData">
                    <span :key="'sep-' + root.id" class="spp-mchip-sep" />
                    <span :key="root.id" :class="['spp-mchip', 'is-root', { on: isNodeOn(root.id) }]" @click="pickList(root.id === 'root' ? '' : root.id)">
                        <i :class="root.id === 'sea' ? 'el-icon-ship' : 'el-icon-position'" />{{ root.label }}<b v-if="root.count">{{ root.count }}</b></span>
                    <span v-for="c in root.children" :key="c.id" :class="['spp-mchip', { on: isNodeOn(c.id) }]" @click="pickList(c.id)">
                        {{ c.label }}<b v-if="c.count">{{ c.count }}</b></span>
                </template>
            </div>

            <div v-if="!isMobile" class="spp-header">
                <div class="spp-h-title">{{ searching ? $tp('Search results for {q}', { q: '“' + codeQuery + '”' }) : listTitle }}</div>
                <div v-if="searching" class="spp-h-sub">{{ $tp('Searched every list') }} ·
                    <el-button type="text" class="spp-h-back" @click="endSearch(true)"><i class="el-icon-back" /> {{ $tp('Back to {list}', { list: listTitle }) }}</el-button></div>
                <div v-if="boardMode" class="spp-h-sub">{{ $tp('Supplier quotes → iMobile confirms → supplier orders and ships → iMobile receives') }}
                    <span v-if="boardCapped" class="spp-warn"> · {{ $tp('Showing the oldest {n} open lines', { n: 200 }) }}</span></div>
            </div>

            <channel-board v-if="boardMode" :rows="boardRows" :category="activeCategory" :loading="loading" :received-cap="BOARD_RECEIVED"
                :can="can" :can-either="canEither" :mobile="isMobile" @action="onBoardAction" />
            <template v-else>
            <div class="spp-filters">
                <div v-if="!isMobile" class="spp-f-item">
                    <label>{{ $tp('Status') }}</label>
                    <el-select v-model="activeStatus" size="small" :placeholder="$tp('All statuses')" clearable
                        style="width:150px" @change="onStatusChange">
                        <el-option v-for="s in STATUS_FILTERS" :key="s.value" :label="$tp(s.label)" :value="s.value" />
                    </el-select>
                </div>
                <div v-if="!isMobile || mFilters" class="spp-f-item">
                    <label>{{ $tp('Supplier') }}</label>
                    <el-select v-model="activeSupplier" size="small" :placeholder="$tp('All suppliers')" clearable filterable
                        :style="{ width: isMobile ? '100%' : '180px' }" @change="reload">
                        <el-option v-for="s in suppliers" :key="s" :label="s" :value="s" />
                    </el-select>
                </div>
                <!-- SKU / order no / tracking: searches every list, whatever the
                     status / supplier (runSearch, user ask 2026-12-16) -->
                <div class="spp-f-item spp-f-code">
                    <label>{{ $tp('SKU / Order no / Tracking') }}</label>
                    <el-input v-model="codeSearch" size="small" clearable prefix-icon="el-icon-search"
                        :placeholder="$tp('Searches every list')"
                        @keyup.enter.native="runSearch" @clear="endSearch(true)" />
                </div>
                <!-- keywords: the list shown, with its status / supplier (as before 2026-12-11) -->
                <div class="spp-f-item spp-f-grow">
                    <label>{{ $tp('Keywords') }}</label>
                    <el-input v-model="search" size="small" clearable prefix-icon="el-icon-search"
                        :placeholder="$tp('Product, supplier, note…')"
                        @keyup.enter.native="reload" @clear="reload" />
                </div>
                <el-button v-if="isMobile" size="small" icon="el-icon-s-operation" :type="activeSupplier ? 'primary' : 'default'" :plain="!!activeSupplier"
                    :title="$tp('Filters')" class="spp-f-toggle" @click="mFilters = !mFilters" />
                <el-button v-if="!isMobile || mFilters" size="small" @click="resetFilters">{{ $tp('Reset') }}</el-button>
            </div>

            <!-- Status cards double as the status filter (no Received / Cancelled
                 cards since 2026-12-02 — the filter above still has them). -->
            <div class="spp-kpis">
                <div v-for="s in KPI_LIST" :key="s.value" class="spp-kpi" :class="{ active: activeStatus === s.value }"
                    :title="s.hint ? $tp(s.hint) : ''" @click="toggleStatus(s.value)">
                    <div class="spp-kpi-icon" :style="{ background: s.bg, color: s.color }"><i :class="s.icon" /></div>
                    <div class="spp-kpi-body">
                        <div class="spp-kpi-label">{{ $tp(s.label) }}</div>
                        <div class="spp-kpi-count">{{ byStatus[s.value] || 0 }}</div>
                    </div>
                </div>
            </div>

            <!-- Height is measured (whatever the header rows take on this screen);
                 `compact` drops the wide columns and folds their facts into the
                 product cell. -->
            <!-- phone: the lines as cards, with the table's actions -->
            <div v-if="isMobile" v-loading="loading" class="spp-mcards">
                <order-card v-for="r in rows" :key="r._id" :row="r" :can="can" :can-either="canEither" show-status detailed :placeholder="false"
                    @action="onBoardAction" />
                <div v-if="!rows.length && !loading" class="spp-empty spp-mempty">{{ $tp('No purchase orders here') }}</div>
            </div>
            <el-table v-else ref="table" v-loading="loading" :data="rows" size="mini" :height="tableHeight" class="spp-table"
                :row-class-name="rowClass" row-key="_id" @selection-change="onSelect" @row-click="onRowClick">
                <!-- tick lines to print their labels together (2026-11-04) -->
                <el-table-column type="selection" width="40" align="center" reserve-selection class-name="spp-sel-col" :fixed="!compact" />
                <!-- The day the line was raised; the SP- number stays internal. -->
                <el-table-column :label="$tp('Date')" :width="compact ? 92 : 100" align="center" :fixed="!compact">
                    <template slot-scope="s">{{ fmtDay(s.row.createdAt) }}</template>
                </el-table-column>
                <el-table-column :label="$tp('Product')" :min-width="compact ? 220 : 300" :fixed="!compact">
                    <template slot-scope="s">
                        <div class="spp-prod-name">
                            {{ s.row.productName }}<a v-if="s.row.itemId" class="spp-prod-zoho" :href="zohoLink(s.row.itemId)"
                                target="_blank" rel="noopener" :title="$tp('Open in Zoho')"><i class="el-icon-link" /></a>
                        </div>
                        <div class="spp-sub">
                            <span v-if="s.row.sku">SKU: {{ s.row.sku }}</span>
                            <span v-if="s.row.category" class="spp-cat">{{ catLabel(s.row.category) }}</span>
                            <!-- Special Order: the account that raised it (user 2026-10-08) -->
                            <span v-if="specialBy(s.row)" class="spp-for" :title="$tp('Created by')"><i class="el-icon-user" /> {{ specialBy(s.row) }}</span>
                            <span v-if="s.row.urgent" class="spp-urgent" :title="s.row.urgentBy ? $tp('Marked urgent by {by}', { by: s.row.urgentBy }) : ''">
                                <i class="el-icon-warning" /> {{ $tp('Urgent') }}</span>
                            <!-- raised from InFlow for a customer's order (2026-10-14); OSCAR prints Oscar's labels -->
                            <span v-if="s.row.forCustomer" class="spp-tag-for" :title="s.row.dispatchRef && s.row.dispatchRef.invoiceNumber ? $tp('For {c} — {no}', { c: s.row.forCustomer, no: s.row.dispatchRef.invoiceNumber }) : s.row.forCustomer">{{ s.row.forCustomer }}</span>
                            <span v-if="s.row.images && s.row.images.length" class="spp-photos" :title="$tp('Photos')" @click="openDetail(s.row)">
                                <i class="el-icon-picture" /> {{ s.row.images.length }}</span>
                            <!-- Small screens: the supplier and order date live here instead of their own columns. -->
                            <span v-if="compact && s.row.supplier" class="spp-fold">· {{ s.row.supplier }}</span>
                            <span v-if="compact && s.row.orderedAt" class="spp-fold">· {{ $tp('Ordered') }} {{ fmtDay(s.row.orderedAt) }}</span>
                            <!-- Went through To Confirm and was confirmed — the mark stays. -->
                            <span v-if="s.row.confirmed" class="spp-tag-ok" :title="confirmedTitle(s.row.confirmed)">
                                <i class="el-icon-circle-check" /> {{ $tp('Confirmed') }}</span>
                            <!-- A New Product / Special Order is quoted, then confirmed, before it is ordered. -->
                            <span v-if="awaitsQuote(s.row)" class="spp-tag-quote" :title="$tp('Quote it first; the quote moves it to To Confirm.')">
                                <i class="el-icon-price-tag" /> {{ $tp('Needs a quote') }}</span>
                            <!-- a New Product not in Zoho yet: make the item there (user ask 2026-10-08) -->
                            <a v-if="canZohoCreate(s.row)" class="spp-zoho-create" @click="openZohoCreate(s.row)">
                                <i class="el-icon-upload2" /> {{ $tp('Create in Zoho') }}</a>
                        </div>
                        <div v-if="s.row.note" class="spp-note">{{ $tp('Note') }}: {{ s.row.note }}</div>
                        <div v-if="s.row.splitFrom" class="spp-sub"><i class="el-icon-share" /> {{ $tp('Remainder of a short shipment') }}</div>
                        <div v-if="s.row.status === 'shortage' && s.row.shortageNote" class="spp-note spp-warn">{{ s.row.shortageNote }}</div>
                        <div v-if="s.row.status === 'toConfirm' && s.row.confirmNote" class="spp-note spp-confirm"><i class="el-icon-question" /> {{ s.row.confirmNote }}</div>
                    </template>
                </el-table-column>
                <el-table-column :label="$tp('Qty')" :width="compact ? 56 : 66" align="center">
                    <template slot-scope="s">{{ s.row.orderQty }}</template>
                </el-table-column>
                <!-- An ordered line's price is changed inline (click the price →
                     number + ✓ / ✗, Enter saves, Esc cancels). Save runs on
                     click (after the input's blur commits), cancel on
                     mousedown (before a re-render swallows it) — as on Order
                     Batches. -->
                <el-table-column :label="$tp('Unit Price')" :width="compact ? 128 : 136" align="center">
                    <template slot-scope="s">
                        <div v-if="priceEdit.id === s.row._id" class="spp-pedit" @click.stop>
                            <el-input-number v-model="priceEdit.value" size="mini" :min="0" :precision="2" :controls="false"
                                class="spp-pinput" placeholder="¥" @keyup.enter.native="priceEnter($event, s.row)" @keyup.esc.native="cancelPriceEdit" />
                            <el-button type="text" size="mini" icon="el-icon-check" class="spp-psave" :loading="priceSaving" @click="savePrice(s.row)" />
                            <el-button type="text" size="mini" icon="el-icon-close" class="spp-pcancel" @mousedown.native.prevent="cancelPriceEdit" />
                        </div>
                        <div v-else :class="{ 'spp-pview': canPrice(s.row) }" :title="canPrice(s.row) ? $tp('Click to change the unit price') : ''"
                            @click="canPrice(s.row) && startPriceEdit(s.row)">
                            <span v-if="s.row.unitPrice != null">{{ yuan(s.row.unitPrice) }}</span>
                            <span v-else-if="s.row.quotedPrice != null">{{ yuan(s.row.quotedPrice) }} <span class="spp-quote-tag">{{ $tp('quote') }}</span></span>
                            <span v-else>—</span>
                            <i v-if="canPrice(s.row)" class="el-icon-edit spp-pencil" />
                        </div>
                    </template>
                </el-table-column>
                <el-table-column v-if="!compact" :label="$tp('Supplier')" width="104" align="center" show-overflow-tooltip>
                    <template slot-scope="s">{{ s.row.supplier || '—' }}</template>
                </el-table-column>
                <el-table-column v-if="!compact" :label="$tp('Ordered')" width="122" align="center">
                    <template slot-scope="s">{{ fmtWhen(s.row.orderedAt) }}</template>
                </el-table-column>
                <el-table-column :label="$tp('Shipped')" :width="compact ? 118 : 160" align="center">
                    <template slot-scope="s">
                        <template v-if="s.row.shippedQty != null">
                            <div><b :class="s.row.shippedQty < s.row.orderQty ? 'spp-qty-short' : 'spp-qty-full'">{{ s.row.shippedQty }}</b><span class="spp-sub"> · {{ fmtDay(s.row.shippedAt) }}</span></div>
                            <div class="spp-sub">
                                <router-link v-if="s.row.batchNo" class="spp-link"
                                    :to="{ path: '/sparePartsPurchase/batches', query: { batch: s.row.batchNo } }">{{ s.row.batchNo }}</router-link>
                                <el-tag v-else-if="s.row.completed" size="mini" type="info" effect="plain">{{ $tp('completed by hand') }}</el-tag>
                                <a v-if="s.row.tracking" class="spp-link" :href="dhlLink(s.row.tracking)" target="_blank"
                                    rel="noopener" :title="s.row.tracking">{{ s.row.tracking }}</a>
                            </div>
                        </template>
                        <span v-else>—</span>
                    </template>
                </el-table-column>
                <el-table-column v-if="!compact" :label="$tp('Received')" width="104" align="center">
                    <template slot-scope="s">
                        <template v-if="s.row.receivedAt">
                            <div>{{ fmtDay(s.row.receivedAt) }}</div>
                            <div v-if="s.row.receivedQty != null && s.row.receivedQty !== s.row.shippedQty" class="spp-sub spp-warn">
                                {{ $tp('{n} received', { n: s.row.receivedQty }) }}</div>
                        </template>
                        <span v-else>—</span>
                    </template>
                </el-table-column>
                <el-table-column :label="$tp('Status')" :width="compact ? 84 : 92" align="center">
                    <template slot-scope="s">
                        <span class="spp-status" :style="statusStyle(shownStatus(s.row))">{{ statusLabel(shownStatus(s.row)) }}</span>
                    </template>
                </el-table-column>
                <el-table-column :label="$tp('Actions')" align="center" :width="compact ? 124 : 176" fixed="right">
                    <template slot-scope="s">
                        <!-- Details is always one click away; the rest sits under "…".
                             Small screens: icons only, the words in tooltips. -->
                        <el-tooltip :content="$tp('Details')" placement="top">
                            <el-button size="mini" type="text" icon="el-icon-view" @click="openDetail(s.row)" />
                        </el-tooltip>
                        <!-- The part label, on any line (was ordered-only until 2026-09-30) —
                             one; copies are set when printing. -->
                        <el-tooltip :content="$tp('Print label')" placement="top">
                            <el-button size="mini" type="text" icon="el-icon-printer" class="spp-act-label" @click="printLineLabels(s.row)" />
                        </el-tooltip>
                        <el-tooltip v-if="can('spp:order:supply') && awaitsQuote(s.row)" :content="$tp('Quote')" placement="top" :disabled="!compact">
                            <el-button size="mini" type="text" icon="el-icon-price-tag" class="spp-act-quote" @click="openQuote(s.row)">{{ compact ? '' : $tp('Quote') }}</el-button>
                        </el-tooltip>
                        <!-- icon only (user ask 2026-10-13), the words in the tooltip -->
                        <el-tooltip v-else-if="can('spp:order:supply') && (s.row.status === 'pending' || s.row.status === 'shortage')"
                            :content="$tp('Place order')" placement="top">
                            <el-button size="mini" type="text" icon="el-icon-document-checked" @click="openPlace(s.row)" />
                        </el-tooltip>
                        <!-- A parked line: the decision is the main action. -->
                        <el-tooltip v-if="canEither && s.row.status === 'toConfirm'" :content="$tp('Confirm')" placement="top" :disabled="!compact">
                            <el-button size="mini" type="text" icon="el-icon-check" class="spp-act-confirm" @click="confirm(s.row)">{{ compact ? '' : $tp('Confirm') }}</el-button>
                        </el-tooltip>
                        <el-dropdown v-if="['pending', 'toConfirm', 'ordered', 'shortage', 'cancelled'].includes(s.row.status) || canUrgent(s.row)"
                            trigger="click" @command="(cmd) => cmd()">
                            <el-button size="mini" type="text" icon="el-icon-more" class="spp-more" />
                            <el-dropdown-menu slot="dropdown">
                                <!-- urgent: leads the list, highlighted (2026-10-29) -->
                                <el-dropdown-item v-if="canUrgent(s.row)" :command="() => toggleUrgent(s.row)"
                                    :icon="s.row.urgent ? 'el-icon-warning-outline' : 'el-icon-warning'" class="spp-dd-urgent">
                                    {{ s.row.urgent ? $tp('Not urgent') : $tp('Mark urgent') }}</el-dropdown-item>
                                <el-dropdown-item v-if="can('spp:order:supply') && ['pending', 'shortage', 'ordered', 'toConfirm'].includes(s.row.status)"
                                    :command="() => openQuote(s.row)" icon="el-icon-price-tag">{{ $tp('Quote') }}</el-dropdown-item>
                                <el-dropdown-item v-if="canEither && ['pending', 'ordered', 'shortage'].includes(s.row.status) && !awaitsQuote(s.row)"
                                    :command="() => toConfirm(s.row)" icon="el-icon-question">{{ $tp('To Confirm') }}</el-dropdown-item>
                                <el-dropdown-item v-if="can('spp:order:supply') && (s.row.status === 'pending' || s.row.status === 'ordered')"
                                    :command="() => markShortage(s.row)" icon="el-icon-remove-outline">{{ $tp('Shortage') }}</el-dropdown-item>
                                <el-dropdown-item v-if="canEither && ['pending', 'shortage', 'toConfirm'].includes(s.row.status)"
                                    :command="() => cancel(s.row)" icon="el-icon-circle-close" divided>{{ $tp('Cancel order') }}</el-dropdown-item>
                                <el-dropdown-item v-if="canEither && (s.row.status === 'shortage' || s.row.status === 'cancelled')"
                                    :command="() => reopen(s.row)" icon="el-icon-refresh-left">{{ $tp('Reopen') }}</el-dropdown-item>
                                <!-- 空运 ↔ 海运 (2026-12-02) -->
                                <el-dropdown-item v-if="canSwitchFreight(s.row)" :command="() => switchFreight(s.row)"
                                    :icon="isSeaLine(s.row) ? 'el-icon-position' : 'el-icon-ship'" divided>
                                    {{ isSeaLine(s.row) ? $tp('Move to Air Freight') : $tp('Move to Sea Freight') }}</el-dropdown-item>
                                <!-- sent and received outside the system (user ask 2026-10-13): closes as received, no batch -->
                                <el-dropdown-item v-if="(can('spp:order:receive') || can('spp:order:complete')) && ['pending', 'toConfirm', 'ordered', 'shortage'].includes(s.row.status)"
                                    :command="() => openComplete(s.row)" icon="el-icon-circle-check" divided>{{ $tp('Mark as completed') }}</el-dropdown-item>
                            </el-dropdown-menu>
                        </el-dropdown>
                    </template>
                </el-table-column>
                <template slot="empty">
                    <span class="spp-empty">{{ $tp('No purchase orders here') }}</span>
                </template>
            </el-table>

            <div class="spp-pager">
                <el-pagination background :small="isMobile" :pager-count="isMobile ? 5 : 7"
                    :layout="isMobile ? 'total, prev, pager, next' : 'total, sizes, prev, pager, next, jumper'" :total="total"
                    :page-size="pageSize" :page-sizes="[10, 20, 50, 100]" :current-page="page"
                    @current-change="onPage" @size-change="onSize" />
            </div>
            </template>
        </div>

        <!-- ── Add Item: Zoho items from the register → Pending lines ── -->
        <add-item-dialog :visible.sync="addVisible" :default-sea="activeCategory === '海运'" :fixed-category="activeCategory === 'Warranty' ? 'Warranty' : ''" :mobile="isMobile" @added="load" />

        <!-- ── Place order (one line) ───────────────────────────────── -->
        <el-dialog :visible.sync="placeVisible" :width="dlgWidth('480px')" :custom-class="mDlg" append-to-body>
            <div slot="title" class="spp-dlg-head"><i class="el-icon-document-checked" /> {{ $tp('Place order') }}</div>
            <div v-if="placeRow" class="spp-card">
                <div class="spp-line-name" :title="placeRow.productName">{{ placeRow.productName }}</div>
                <div class="spp-sub">{{ fmtDay(placeRow.createdAt) }} · SKU: {{ placeRow.sku || '—' }} · {{ $tp('Qty') }} {{ placeRow.orderQty }}</div>
                <div v-if="placeRow.note" class="spp-note">{{ $tp('Note') }}: {{ placeRow.note }}</div>
            </div>
            <el-form label-position="top" size="small" @submit.native.prevent>
                <div class="spp-row">
                    <el-form-item :label="$tp('Supplier')" class="spp-col">
                        <el-select v-model="placeForm.supplier" :placeholder="$tp('Select or type')" filterable allow-create
                            default-first-option clearable style="width:100%">
                            <el-option v-for="s in suppliers" :key="s" :label="s" :value="s" />
                        </el-select>
                    </el-form-item>
                    <el-form-item :label="$tp('Unit Price') + ' (' + $tp('optional') + ')'" class="spp-col">
                        <el-input v-model="placeForm.unitPrice" type="number" min="0" placeholder="0.00" style="width:100%">
                            <template slot="prepend">¥</template>
                        </el-input>
                    </el-form-item>
                </div>
                <div class="spp-hint"><i class="el-icon-time" /> {{ $tp('The order time is recorded as now and the line moves to Ordered.') }}
                    {{ $tp('The price can wait until the line ships.') }}</div>
            </el-form>
            <span slot="footer" class="spp-dlg-foot">
                <el-button size="small" @click="placeVisible = false">{{ $tp('Cancel') }}</el-button>
                <el-button type="primary" size="small" icon="el-icon-check" :loading="placing" @click="submitPlace">{{ $tp('Confirm order') }}</el-button>
            </span>
        </el-dialog>

        <!-- ── Order New Product / Special Order: a product not in Zoho yet,
             or one ordered for someone. Both are quoted first, confirmed,
             then ordered as usual (user rules 2026-10-06). ───────────── -->
        <el-dialog :visible.sync="newVisible" :width="dlgWidth('600px')" :top="isMobile ? '3vh' : '15vh'" append-to-body :custom-class="'spp-np-dlg ' + mDlg"
            @opened="focusNewName" @closed="clearNewFiles">
            <div slot="title" class="spp-dlg-head"><i :class="isSpecial ? 'el-icon-star-off' : 'el-icon-circle-plus-outline'" /> {{ $tp(isSpecial ? 'New Special Order' : 'Order New Product') }}</div>
            <!-- a screenshot pasted anywhere in the dialog becomes a photo -->
            <div @paste="onNewPaste">
                <!-- which list it goes on -->
                <div class="spp-np-types">
                    <div v-for="t in newTypes" :key="t.category" :class="['spp-np-type', { on: newForm.category === t.category }]" @click="newForm.category = t.category">
                        <i :class="t.icon" class="spp-np-type-icon" />
                        <div class="spp-np-type-text">
                            <div class="spp-np-type-title">{{ catLabel(t.category) }}</div>
                            <div class="spp-np-type-sub">{{ $tp(t.sub) }}</div>
                        </div>
                        <i v-if="newForm.category === t.category" class="el-icon-success spp-np-type-tick" />
                    </div>
                </div>
                <!-- the road both take -->
                <div v-if="!isMobile" class="spp-np-steps">
                    <span class="spp-np-step is-now"><b>1</b>{{ $tp('Order it') }}</span>
                    <!-- a Special Order without "Needs a quote first" skips the quote and confirm steps -->
                    <template v-if="!isSpecial || newForm.needsQuote">
                        <i class="el-icon-arrow-right" />
                        <span class="spp-np-step"><b>2</b>{{ $tp('Supplier quotes') }}</span>
                        <i class="el-icon-arrow-right" />
                        <span class="spp-np-step"><b>3</b>{{ $tp('You confirm') }}</span>
                        <i class="el-icon-arrow-right" />
                        <span class="spp-np-step"><b>4</b>{{ $tp('Ordered as usual') }}</span>
                    </template>
                    <template v-else>
                        <i class="el-icon-arrow-right" />
                        <span class="spp-np-step"><b>2</b>{{ $tp('Ordered as usual') }}</span>
                    </template>
                </div>
                <el-form label-position="top" size="small" class="spp-np-form" @submit.native.prevent>
                    <div class="spp-row">
                        <el-form-item :label="$tp('Product name')" required class="spp-col">
                            <el-input ref="newName" v-model="newForm.productName" maxlength="200" clearable
                                :placeholder="$tp('e.g. Samsung Galaxy Z Flip 7 FE (F761) Main Battery')" @keyup.enter.native="submitNewProduct(false)" />
                        </el-form-item>
                        <el-form-item :label="$tp('Quantity')" required class="spp-np-qty">
                            <el-input-number v-model="newForm.orderQty" :min="1" :max="99999" :precision="0" controls-position="right" style="width:110px" />
                        </el-form-item>
                    </div>
                    <!-- a Special Order says who it is for, and whether it is urgent -->
                    <div v-if="isSpecial" class="spp-row">
                        <el-form-item :label="$tp('For')" class="spp-col">
                            <el-select v-model="newForm.requestedFor" filterable allow-create default-first-option clearable
                                :placeholder="$tp('Who is it for? Pick or type')" style="width:100%">
                                <el-option v-for="n in REQUESTED_FOR" :key="n" :label="n" :value="n" />
                            </el-select>
                        </el-form-item>
                        <el-form-item :label="$tp('Urgent')" class="spp-np-urgent">
                            <el-checkbox v-model="newForm.urgent" border>{{ $tp('Urgent') }}</el-checkbox>
                        </el-form-item>
                        <!-- ticked (the default): the supplier quotes it and iMobile confirms before it is
                             ordered; unticked: it goes straight to Pending like any other line (2026-10-14) -->
                        <el-form-item :label="$tp('Quote')" class="spp-np-urgent">
                            <el-checkbox v-model="newForm.needsQuote" border>{{ $tp('Needs a quote first') }}</el-checkbox>
                        </el-form-item>
                    </div>
                    <el-form-item :label="$tp('Note')">
                        <el-input v-model="newForm.note" type="textarea" :rows="2" resize="none" maxlength="500"
                            :placeholder="$tp('Optional — a link, a photo reference, the colour…')" />
                    </el-form-item>
                    <el-form-item class="spp-np-photo-item">
                        <span slot="label">{{ $tp('Photos') }} <span class="spp-np-opt">{{ $tp('optional — click, or paste a screenshot') }}</span></span>
                        <el-upload action="#" list-type="picture-card" accept="image/*" multiple :auto-upload="false" :limit="MAX_IMAGES"
                            :file-list="newFiles" :on-change="onNewFiles" :on-remove="onNewFiles" :on-exceed="onNewExceed" :on-preview="previewNewFile"
                            :class="['spp-np-photos', { full: newFiles.length >= MAX_IMAGES }]">
                            <i class="el-icon-plus" />
                        </el-upload>
                    </el-form-item>
                </el-form>
                <!-- "Save & add another" keeps the dialog open; what went in shows here -->
                <div v-if="newAdded.length" class="spp-np-added">
                    <div class="spp-np-added-title"><i class="el-icon-circle-check" /> {{ $tp('Added just now') }} ({{ newAdded.length }})</div>
                    <div v-for="a in newAdded" :key="a.no" class="spp-np-added-row">
                        <i :class="a.category === 'Special Order' ? 'el-icon-star-off' : 'el-icon-circle-plus-outline'" class="spp-np-added-icon" />
                        <span class="spp-np-added-name" :title="a.name">{{ a.name }}</span>
                        <span v-if="a.requestedFor" class="spp-for">{{ a.requestedFor }}</span>
                        <span v-if="a.urgent" class="spp-urgent">{{ $tp('Urgent') }}</span>
                        <span v-if="a.photos" class="spp-sub"><i class="el-icon-picture" /> {{ a.photos }}</span>
                        <b>× {{ a.qty }}</b>
                    </div>
                </div>
            </div>
            <span slot="footer" class="spp-dlg-foot">
                <el-button size="small" @click="newVisible = false">{{ newAdded.length ? $tp('Done') : $tp('Cancel') }}</el-button>
                <el-button size="small" icon="el-icon-plus" :loading="newSaving === 'again'" :disabled="!!newSaving"
                    @click="submitNewProduct(true)">{{ $tp('Save & add another') }}</el-button>
                <el-button type="primary" size="small" icon="el-icon-check" :loading="newSaving === 'close'" :disabled="!!newSaving"
                    @click="submitNewProduct(false)">{{ $tp(isSpecial ? 'New Special Order' : 'Order New Product') }}</el-button>
            </span>
        </el-dialog>

        <!-- ── Mark as completed (user ask 2026-10-13): a line that was sent and
             received before the system tracked it closes as received here —
             no batch, no Zoho PO — and shows under Received. ── -->
        <el-dialog :visible.sync="completeVisible" :width="dlgWidth('440px')" :custom-class="mDlg" append-to-body>
            <div slot="title" class="spp-dlg-head"><i class="el-icon-circle-check" /> {{ $tp('Mark as completed') }}</div>
            <div v-if="completeRow" class="spp-card">
                <div class="spp-line-name" :title="completeRow.productName">{{ completeRow.productName }}</div>
                <div class="spp-sub">{{ completeRow.orderNo }} · SKU: {{ completeRow.sku || '—' }} · {{ $tp('Qty') }} {{ completeRow.orderQty }}<span v-if="completeRow.supplier"> · {{ completeRow.supplier }}</span></div>
            </div>
            <el-form label-position="top" size="small" @submit.native.prevent>
                <el-form-item :label="$tp('Received on')">
                    <el-date-picker v-model="completeForm.receivedAt" type="date" value-format="yyyy-MM-dd" format="yyyy-MM-dd"
                        :clearable="false" :editable="false" style="width:100%" />
                </el-form-item>
                <el-form-item :label="$tp('Note') + ' (' + $tp('optional') + ')'">
                    <el-input v-model="completeForm.note" maxlength="200" :placeholder="$tp('Optional')" clearable />
                </el-form-item>
                <div class="spp-hint"><i class="el-icon-info" /> {{ $tp('For a line that was sent and received outside the system: no batch and no Zoho purchase order are created — the line closes as received on its ordered quantity') }}</div>
            </el-form>
            <span slot="footer">
                <el-button size="small" @click="completeVisible = false">{{ $tp('Cancel') }}</el-button>
                <el-button type="success" size="small" icon="el-icon-circle-check" :loading="completeSaving" @click="submitComplete">{{ $tp('Mark as completed') }}</el-button>
            </span>
        </el-dialog>

        <!-- ── Quote ────────────────────────────────────────────────── -->
        <el-dialog :visible.sync="quoteVisible" :width="dlgWidth('420px')" :custom-class="mDlg" append-to-body>
            <div slot="title" class="spp-dlg-head"><i class="el-icon-price-tag" /> {{ $tp('Quote') }}</div>
            <div v-if="quoteRow" class="spp-card">
                <div class="spp-line-name" :title="quoteRow.productName">{{ quoteRow.productName }}</div>
                <div class="spp-sub">{{ fmtDay(quoteRow.createdAt) }} · SKU: {{ quoteRow.sku || '—' }} · {{ $tp('Qty') }} {{ quoteRow.orderQty }}</div>
            </div>
            <el-form label-position="top" size="small" @submit.native.prevent>
                <el-form-item :label="$tp('Unit Price')">
                    <el-input v-model="quoteForm.unitPrice" type="number" min="0" placeholder="0.00" style="width:100%">
                        <template slot="prepend">¥</template>
                    </el-input>
                </el-form-item>
                <!-- "Quote, then confirm": the line parks in To Confirm with the price. -->
                <el-form-item v-if="quoteRow && quoteRow.status !== 'toConfirm' && !awaitsQuote(quoteRow)">
                    <el-checkbox v-model="quoteForm.toConfirm">{{ $tp('Move to To Confirm') }}</el-checkbox>
                </el-form-item>
                <el-form-item v-if="quoteForm.toConfirm && quoteRow && quoteRow.status !== 'toConfirm'" :label="$tp('Needs confirming')">
                    <el-input v-model="quoteForm.note" type="textarea" :rows="2" resize="none" maxlength="200" show-word-limit
                        :placeholder="awaitsQuote(quoteRow) ? $tp('Optional') : $tp('What needs confirming?')" />
                </el-form-item>
                <div v-if="quoteRow && awaitsQuote(quoteRow)" class="spp-hint"><i class="el-icon-question" />
                    {{ $tp('This line goes to To Confirm with its quote; once confirmed it is ordered as usual.') }}</div>
                <div v-else-if="quoteForm.toConfirm && quoteRow && quoteRow.status !== 'toConfirm'" class="spp-hint"><i class="el-icon-question" />
                    {{ $tp('The line parks in To Confirm with this quote; confirm it to carry on.') }}</div>
                <div v-else class="spp-hint"><i class="el-icon-info" /> {{ $tp('A quote is a reference price only; the status does not change.') }}</div>
            </el-form>
            <span slot="footer" class="spp-dlg-foot">
                <el-button size="small" @click="quoteVisible = false">{{ $tp('Cancel') }}</el-button>
                <el-button type="primary" size="small" icon="el-icon-check" :loading="quoting" @click="submitQuote">{{ $tp('Save quote') }}</el-button>
            </span>
        </el-dialog>

        <!-- ── a New Product line → a Zoho item ─────────────────────── -->
        <create-zoho-item-dialog :visible.sync="zohoVisible" :order="zohoOrder" @created="onZohoCreated" />

        <!-- ── Details ──────────────────────────────────────────────── -->
        <el-dialog :visible.sync="detailVisible" :width="dlgWidth('680px')" :top="isMobile ? '3vh' : '15vh'" :custom-class="mDlg" append-to-body @closed="onDetailClosed">
            <div slot="title" class="spp-dlg-head"><i class="el-icon-document"></i> {{ $tp('Order details') }}<span v-if="detail" class="spp-dlg-no">{{ fmtDay(detail.createdAt) }}</span></div>
            <div v-loading="detailLoading">
                <el-descriptions v-if="detail" :column="isMobile ? 1 : 2" border size="small" class="spp-detail">
                    <el-descriptions-item :label="$tp('Product')" :span="2">
                        <!-- a Special Order's name can be corrected after creation (user ask 2026-10-14) -->
                        <el-input v-if="nameEditable" v-model="detailForm.productName" size="mini" maxlength="200" class="spp-name-edit" />
                        <template v-else>{{ detail.productName }}</template><a v-if="detail.itemId" class="spp-prod-zoho" :href="zohoLink(detail.itemId)"
                            target="_blank" rel="noopener" :title="$tp('Open in Zoho')"><i class="el-icon-link" /></a>
                        <span v-if="detail.sku" class="spp-sub"> · SKU {{ detail.sku }}</span>
                        <el-button v-if="canZohoCreate(detail)" size="mini" type="primary" plain icon="el-icon-upload2" class="spp-zoho-btn"
                            @click="openZohoCreate(detail)">{{ $tp('Create in Zoho') }}</el-button>
                    </el-descriptions-item>
                    <!-- a Special Order: who it is for, urgent (editable any time) -->
                    <el-descriptions-item v-if="isSpecialDetail" :label="$tp('For')">
                        <el-select v-if="can('spp:order:create')" v-model="detailForm.requestedFor" size="mini" filterable allow-create
                            default-first-option clearable :placeholder="$tp('Pick or type')" style="width:160px">
                            <el-option v-for="n in REQUESTED_FOR" :key="n" :label="n" :value="n" />
                        </el-select>
                        <span v-else>{{ detail.requestedFor || '—' }}</span>
                    </el-descriptions-item>
                    <!-- urgent: any open line (2026-10-29); open urgent lines lead the list -->
                    <el-descriptions-item v-if="urgentEditable || detail.urgent" :label="$tp('Urgent')">
                        <el-checkbox v-if="urgentEditable" v-model="detailForm.urgent">{{ $tp('Urgent') }}</el-checkbox>
                        <span v-else class="spp-urgent">{{ $tp('Urgent') }}</span>
                        <span v-if="detail.urgent && detail.urgentBy" class="spp-sub"> · {{ detail.urgentBy }} · {{ fmtDay(detail.urgentAt) }}</span>
                    </el-descriptions-item>
                    <el-descriptions-item v-if="isSpecialDetail" :label="$tp('Quote')">
                        <el-checkbox v-if="quoteEditable" v-model="detailForm.needsQuote">{{ $tp('Needs a quote first') }}</el-checkbox>
                        <span v-else>{{ detail.needsQuote === false ? $tp('No quote needed') : $tp('Needs a quote first') }}</span>
                    </el-descriptions-item>
                    <el-descriptions-item label="SKU">{{ detail.sku || '—' }}</el-descriptions-item>
                    <el-descriptions-item :label="$tp('Category')">
                        <el-select v-if="editable" v-model="detailForm.category" size="mini" style="width:160px">
                            <el-option v-for="c in categoryOptions" :key="c" :label="catLabel(c)" :value="c" />
                        </el-select>
                        <span v-else>{{ catLabel(detail.category) }}</span>
                    </el-descriptions-item>
                    <el-descriptions-item :label="$tp('Status')">
                        <span class="spp-status" :style="statusStyle(shownStatus(detail))">{{ statusLabel(shownStatus(detail)) }}</span>
                    </el-descriptions-item>
                    <el-descriptions-item v-if="detail.status === 'toConfirm'" :label="$tp('Needs confirming')" :span="2">
                        <span class="spp-confirm">{{ detail.confirmNote || '—' }}</span>
                        <span class="spp-sub"> · {{ $tp('back to Pending once confirmed') }}</span>
                    </el-descriptions-item>
                    <el-descriptions-item v-if="detail.confirmed" :label="$tp('Confirmed')" :span="2">
                        <span class="spp-tag-ok"><i class="el-icon-circle-check" /> {{ fmtWhen(detail.confirmed.at) }}<span v-if="detail.confirmed.by"> · {{ detail.confirmed.by }}</span></span>
                        <span v-if="detail.confirmed.question" class="spp-sub"> · {{ detail.confirmed.question }}</span>
                        <span v-if="detail.confirmed.answer" class="spp-sub"> → {{ detail.confirmed.answer }}</span>
                    </el-descriptions-item>
                    <el-descriptions-item :label="$tp('Supplier')">{{ detail.supplier || '—' }}</el-descriptions-item>
                    <el-descriptions-item :label="$tp('Qty')">
                        <el-input-number v-if="editable" v-model="detailForm.orderQty" :min="1" :precision="0" :step="1"
                            size="mini" controls-position="right" style="width:130px" />
                        <span v-else>{{ detail.orderQty }}</span>
                    </el-descriptions-item>
                    <el-descriptions-item :label="$tp('Unit Price')">
                        <span v-if="detail.unitPrice != null">{{ yuan(detail.unitPrice) }}</span>
                        <span v-else-if="detail.quotedPrice != null">{{ yuan(detail.quotedPrice) }} <span class="spp-quote-tag">{{ $tp('quote') }}</span></span>
                        <span v-else>—</span>
                    </el-descriptions-item>
                    <el-descriptions-item :label="$tp('Line total')">{{ yuan(detail.lineTotal) }}</el-descriptions-item>
                    <el-descriptions-item :label="$tp('Ordered')">{{ fmtWhen(detail.orderedAt) }}<span v-if="detail.orderedBy" class="spp-sub"> · {{ detail.orderedBy }}</span></el-descriptions-item>
                    <el-descriptions-item :label="$tp('Shipped')">
                        <template v-if="detail.shippedQty != null">{{ detail.shippedQty }} · {{ fmtDay(detail.shippedAt) }}
                            <router-link v-if="detail.batchNo" class="spp-link" :to="{ path: '/sparePartsPurchase/batches', query: { batch: detail.batchNo } }">{{ detail.batchNo }}</router-link>
                            <el-tag v-else-if="detail.completed" size="mini" type="info" effect="plain">{{ $tp('completed by hand') }}</el-tag>
                        </template>
                        <span v-else>—</span>
                    </el-descriptions-item>
                    <el-descriptions-item :label="$tp('Tracking')">
                        <a v-if="detail.tracking" class="spp-link" :href="dhlLink(detail.tracking)" target="_blank" rel="noopener">{{ detail.tracking }}</a>
                        <span v-else>—</span>
                    </el-descriptions-item>
                    <el-descriptions-item :label="$tp('Received')">
                        <template v-if="detail.receivedAt">{{ detail.receivedQty }} · {{ fmtDay(detail.receivedAt) }}<span v-if="detail.receivedBy" class="spp-sub"> · {{ detail.receivedBy }}</span></template>
                        <span v-else>—</span>
                    </el-descriptions-item>
                    <el-descriptions-item :label="$tp('Created')">{{ fmtWhen(detail.createdAt) }}<span v-if="detail.createdBy" class="spp-sub"> · {{ detail.createdBy }}</span></el-descriptions-item>
                </el-descriptions>
                <div v-if="detail" class="spp-detail-note">
                    <div class="spp-detail-label">{{ $tp('Note') }}</div>
                    <el-input v-if="can('spp:order:create')" v-model="detailForm.note" type="textarea" :rows="2" resize="none"
                        maxlength="200" show-word-limit :placeholder="$tp('Optional')" />
                    <div v-else>{{ detail.note || '—' }}</div>
                </div>
                <!-- photos: saved straight away (not with Save) -->
                <div v-if="detail" class="spp-detail-note">
                    <div class="spp-detail-label">{{ $tp('Photos') }} <span class="spp-sub">{{ (detail.images || []).length }} / {{ MAX_IMAGES }}</span></div>
                    <div class="spp-photo-row">
                        <div v-for="im in detail.images || []" :key="im.id" class="spp-photo">
                            <el-image :src="im.url" fit="cover" :preview-src-list="(detail.images || []).map(i => i.url)" class="spp-photo-img" />
                            <i v-if="canEither" class="el-icon-close spp-photo-del" :title="$tp('Remove photo')" @click="removePhoto(im)" />
                        </div>
                        <el-upload v-if="canEither && (detail.images || []).length < MAX_IMAGES" action="#" :show-file-list="false" accept="image/*"
                            :http-request="addPhoto" :disabled="photoBusy" class="spp-photo-add">
                            <div v-loading="photoBusy" class="spp-photo-add-box"><i class="el-icon-plus" /></div>
                        </el-upload>
                        <span v-if="!(detail.images || []).length && !canEither" class="spp-sub">—</span>
                    </div>
                </div>
                <div v-if="detail && detail.history && detail.history.length" class="spp-history">
                    <div class="spp-detail-label">{{ $tp('History') }}</div>
                    <div v-for="(h, i) in detail.history" :key="i" class="spp-hist-row">
                        <span class="spp-hist-when">{{ fmtWhen(h.at) }}</span>
                        <span class="spp-hist-action">{{ actionLabel(h.action) }}</span>
                        <span v-if="h.by" class="spp-sub">{{ h.by }}</span>
                        <span v-if="h.detail" :class="['spp-sub', { 'spp-hist-split': isSplitEntry(h) }]">{{ histText(h) }}</span>
                    </div>
                </div>
            </div>
            <span slot="footer" class="spp-dlg-foot">
                <el-button size="small" @click="detailVisible = false">{{ $tp('Close') }}</el-button>
                <el-button v-if="can('spp:order:create')" type="primary" size="small" icon="el-icon-check" :loading="detailSaving"
                    @click="saveDetail">{{ $tp('Save') }}</el-button>
            </span>
        </el-dialog>

        <!-- ── Part labels (50×40: product name + SKU barcode), the PDF
             previewed, then printed or saved ─────────────────────────── -->
        <el-dialog :title="labelTitle" :visible.sync="labelVisible" :width="dlgWidth('560px')" :custom-class="mDlg" append-to-body top="5vh" @closed="cleanupLabels">
            <!-- Portrait = the same label turned 90° on a 40 × 50 page, for a
                 printer whose label stock runs the other way; remembered. -->
            <div v-if="!labelOscar" class="label-orient">
                <span>{{ $tp('Orientation') }}</span>
                <el-radio-group v-model="labelOrientation" size="mini" @change="onLabelOrientation">
                    <el-radio-button label="portrait">{{ $tp('Portrait') }}</el-radio-button>
                    <el-radio-button label="landscape">{{ $tp('Landscape') }}</el-radio-button>
                </el-radio-group>
                <span class="label-orient-gap">{{ $tp('Size') }}</span>
                <el-radio-group v-model="labelSize" size="mini" @change="onLabelSize">
                    <el-radio-button v-for="z in LABEL_SIZES" :key="z.key" :label="z.key">{{ $tp(z.label) }}</el-radio-button>
                </el-radio-group>
                <span v-if="labelSize === '40x30x2'">{{ $tp(labelMulti ? '2 labels per page, side by side' : 'The label prints twice, side by side — each copy in the printer dialog gives 2') }}</span>
            </div>
            <!-- Best Sourcing's labels: 100 × 50 or 70 × 40 (user 2026-11-25); remembered -->
            <div v-if="labelHasBs" class="label-orient">
                <span>{{ $tp('Best Sourcing size') }}</span>
                <el-radio-group v-model="bsLabelSize" size="mini" @change="onBsLabelSize">
                    <el-radio-button v-for="z in BS_LABEL_SIZES" :key="z.key" :label="z.key">{{ z.label }}</el-radio-button>
                </el-radio-group>
            </div>
            <!-- Oscar's barcode labels: 100 × 50 or 60 × 40 (user 2026-12-09); remembered.
                 The supplier card stays 100 × 50 and goes last. -->
            <div v-if="labelHasOscar" class="label-orient">
                <span>{{ $tp('OSCAR size') }}</span>
                <el-radio-group v-model="oscarLabelSize" size="mini" @change="onOscarLabelSize">
                    <el-radio-button v-for="z in OSCAR_LABEL_SIZES" :key="z.key" :label="z.key">{{ z.label }}</el-radio-button>
                </el-radio-group>
                <span v-if="oscarLabelSize !== '100x50'">{{ $tp('Supplier cards stay 100 × 50, at the end of the PDF') }}</span>
            </div>
            <!-- several lines: one label per line (user 2026-11-09; per piece before) -->
            <div v-if="labelMulti" class="label-orient">
                <b>{{ $tp('{n} labels', { n: labelCount }) }}</b>
                <span>{{ $tp('One label per line') }}</span>
            </div>
            <iframe v-if="labelUrl" :src="labelUrl" class="spp-label-frame" title="labels" />
            <span slot="footer" class="spp-dlg-foot">
                <el-button size="small" icon="el-icon-download" @click="downloadLabels">{{ $tp('Download') }}</el-button>
                <el-button size="small" @click="labelVisible = false">{{ $tp('Close') }}</el-button>
                <el-button type="primary" size="small" icon="el-icon-printer" @click="printLabels">{{ $tp('Print') }}</el-button>
            </span>
        </el-dialog>
    </div>
</template>

<script>
import TreePanel from '@/components/TreePanel'
import ChannelBoard from './components/ChannelBoard'
import OrderCard from './components/OrderCard'
import AddItemDialog from './components/AddItemDialog'
import CreateZohoItemDialog from './components/CreateZohoItemDialog'
import { hasPermission } from '@/utils/permission'
import * as XLSX from 'xlsx-js-style'
import {
    listOrders, getOrder, updateOrder, quoteOrder, placeOrder, priceOrder, shortageOrder,
    cancelOrder, reopenOrder, toConfirmOrder, confirmOrder, createOrders, uploadOrderImage, deleteOrderImage, completeOrder,
    switchOrderFreight
} from '@/api/sparePartsPurchase'
import { STATUS_LIST, STATUS_META, REMAINDER_STATUS, OVERDUE_STATUS, PENDING_NEW_STATUS, shownStatus, ACTION_LABELS, OPEN_STATUSES, CATEGORIES, CHANNELS, REQUESTED_FOR, MAX_IMAGES, awaitsQuote as needsQuote, fmtDay, fmtWhen, yuan, dhlLink, zohoLink, detailText, todayYmd } from './shared'

// The channels with a list of their own, pinned above the category tree and
// left out of the tree and of 空运 / 海运 (user ask 2026-10-06).
const PINNED = [
    { category: 'New Product', icon: 'el-icon-circle-plus-outline' },
    { category: 'Special Order', icon: 'el-icon-star-off' },
    // replacement parts claimed from the supplier (2026-10-14): added with Add Item, price 0
    { category: 'Warranty', icon: 'el-icon-umbrella' }
]
const PINNED_CATS = PINNED.map(p => p.category)
// The tree's two parents (user ask 2026-10-16): 空运 — every category but the
// pinned ones and 海运 — and 海运, with the same tabs by its lines' item category.
const SEA = '海运' // the stored category; shown as "Sea Freight" (catLabel / freight labels)
// What the Order New Product dialog can raise.
const NEW_TYPES = [
    { category: 'New Product', icon: 'el-icon-circle-plus-outline', sub: 'A product not in Zoho yet' },
    { category: 'Special Order', icon: 'el-icon-star-off', sub: 'Ordered for someone in particular' }
]
const blankNew = (category) => ({ category, productName: '', orderQty: 1, note: '', requestedFor: '', urgent: false, needsQuote: true })
// The board shows every open line and the latest received ones.
const BOARD_OPEN = 200
const BOARD_RECEIVED = 30
// "Remainder" (user ask 2026-12-02): pending lines split off a short shipment,
// counted and filtered apart from Pending (the server's status=remainder with
// splitRemainder=1) and labelled Remainder (shownStatus) — still pending underneath.
// The other pending lines by age (user ask 2026-12-02): Overdue = raised more
// than 7 days ago, Pending = the last 7 days (the server's pendingOld /
// pendingNew; shared.js). The Status filter's "every pending line" option
// reads "All pending" so the two don't clash.
const PENDING_OLD = OVERDUE_STATUS
const PENDING_NEW = PENDING_NEW_STATUS
// the two ages after Pending; Remainder after Ordered (user ask 2026-12-02)
const withRemainder = list => list.reduce((out, s) => (s.value === 'pending' ? [...out, { ...s, label: 'All pending' }, PENDING_OLD, PENDING_NEW]
    : s.value === 'ordered' ? [...out, s, REMAINDER_STATUS] : [...out, s]), [])
// the Status filter: every status (Pending = all of them) + the two ages +
// Remainder; the cards show the two ages instead of Pending and leave out
// Received and Cancelled (user: "not that important" — still in the filter)
const STATUS_FILTERS = withRemainder(STATUS_LIST)
const KPI_LIST = STATUS_FILTERS.filter(s => !['pending', 'received', 'cancelled'].includes(s.value))
import { buildSppLineLabelsPdf, buildSpecialOrderLabelPdf, buildSppMixedLabelsPdf, sppLabelFileName, withLabelNames, getLabelOrientation, setLabelOrientation, getLabelSize, setLabelSize, LABEL_SIZES } from '@/utils/sppLabelPdf'
import { appendOscarLabelsToDoc, appendDispatchLabelsToDoc, isBestSourcingCustomer, getBsLabelSize, setBsLabelSize, BS_LABEL_SIZES, getOscarLabelSize, setOscarLabelSize, OSCAR_LABEL_SIZES } from '@/utils/dispatchItemLabelPdf'

// Ticked lines printed together: ONE label per line (user 2026-11-09 — it was
// one per piece from 2026-11-04). A PDF past MAX_LABELS would stall the page.
const MAX_LABELS = 2000
// a row click ticks the row, except on these (they do their own thing)
const ROW_CLICK_SKIP = 'button, a, input, textarea, .el-dropdown, .el-checkbox, .spp-pview, .spp-pedit, .spp-photos'

// What each audit entry did — English source, translated through $tp.
export default {
    name: 'SppOrders',
    components: { TreePanel, ChannelBoard, OrderCard, AddItemDialog, CreateZohoItemDialog },
    data() {
        return {
            STATUS_LIST,
            STATUS_FILTERS,
            KPI_LIST,
            rows: [],
            total: 0,
            page: 1,
            pageSize: 20,
            loading: false,
            byStatus: {},
            byCategory: {},
            // 海运's lines by their item's category (its tabs' counts)
            bySeaCategory: {},
            categories: [],
            suppliers: [],
            activeCategory: '',
            // a tab under 海运 (activeCategory is then 海运)
            activeSeaCat: '',
            // the open parent in the tree: 'root' (空运) or 'sea' (海运)
            expandedRoot: 'root',
            activeStatus: '',
            activeSupplier: '',
            // the keyword box: narrows the list shown (sent as `search`)
            search: '',
            // the SKU / order no / tracking box's text; codeQuery = the search
            // the list shows (set on Enter), over every list (sent as `code`)
            codeSearch: '',
            codeQuery: '',
            openOnly: true,
            treeInit: false,
            // Place order — one row
            // Mark as completed (2026-10-13)
            completeVisible: false,
            completeRow: null,
            completeForm: { receivedAt: '', note: '' },
            completeSaving: false,
            placeVisible: false,
            placeRow: null,
            placeForm: { supplier: '', unitPrice: undefined },
            placing: false,
            exporting: false,
            // Order New Product
            newVisible: false,
            newForm: blankNew('New Product'),
            // the photos picked / pasted, uploaded once the line exists
            newFiles: [],
            NEW_TYPES,
            REQUESTED_FOR,
            MAX_IMAGES,
            // the pinned lists: 'table' | 'board' — the table by default, not remembered
            pinView: 'table',
            boardRows: [],
            boardCapped: false,
            BOARD_RECEIVED,
            // '' | 'again' (Save & add another) | 'close'
            newSaving: '',
            // what went in while the dialog stayed open
            newAdded: [],
            PINNED,
            // Quote
            quoteVisible: false,
            quoteRow: null,
            quoteForm: { unitPrice: undefined, toConfirm: false, note: '' },
            quoting: false,
            // Details (note / qty / category editable while pending)
            detailVisible: false,
            // a New Product line being created in Zoho
            zohoVisible: false,
            zohoOrder: null,
            detail: null,
            detailLoading: false,
            detailForm: { note: '', orderQty: null, category: '', requestedFor: '', urgent: false, productName: '', needsQuote: true },
            detailSaving: false,
            // a photo uploading in the details; the list reloads on close if any changed
            photoBusy: false,
            photosChanged: false,
            // The ordered line whose price is being typed: { id, value }
            priceEdit: { id: null, value: undefined },
            priceSaving: false,
            // Part labels (PDF preview)
            labelVisible: false,
            labelTitle: '',
            labelUrl: '',
            labelBuild: null,
            labelFileName: '',
            labelOrientation: getLabelOrientation(),
            labelOscar: false, // the preview holds fixed-size labels (Oscar's, or Order Dispatch's for another customer): no size / orientation choice
            labelSize: getLabelSize(),
            LABEL_SIZES,
            labelHasBs: false, // the preview holds Best Sourcing labels: their size switch shows
            bsLabelSize: getBsLabelSize(),
            BS_LABEL_SIZES,
            labelHasOscar: false, // the preview holds Oscar's labels: their size switch shows
            oscarLabelSize: getOscarLabelSize(),
            OSCAR_LABEL_SIZES,
            // ticked lines' labels together (2026-11-04)
            selected: [],
            labelBusy: false,
            labelMulti: false, // the preview holds several lines
            labelSel: null, // { part, oscar, customer }: the lines, label names looked up
            labelCount: 0,
            // Smaller screens (< 1440px): fewer columns, icon-only actions.
            compact: false,
            // Phones (< 768px): no tree, chip strip, cards, folded filters.
            isMobile: false,
            // Add Item dialog
            addVisible: false,
            mFilters: false,
            // The table fills what is left under the header rows.
            tableHeight: 400
        }
    },
    watch: {
        // The header rows may have re-flowed once the counts are in.
        loading(v) { if (!v) this.$nextTick(this.fitTable) },
        // the board / phone cards replace the table, and its ticks go with it
        boardMode(v) { if (v) this.selected = [] },
        isMobile(v) { if (v) this.selected = [] }
    },
    computed: {
        // Two parents (2026-10-16): 空运 — every category, even empty, but the
        // pinned channels and 海运 — and 海运 with the same tabs, its lines by
        // their item's category. The count is the lines still waiting to be
        // placed (pending), in red.
        treeData() {
            const cats = (this.categories.length ? this.categories : CATEGORIES).filter(c => !PINNED_CATS.includes(c) && c !== SEA)
            const pending = (by, cat) => (by[cat] && by[cat].pending) || 0
            const air = cats.map(cat => ({ id: cat, label: this.catLabel(cat), count: pending(this.byCategory, cat) }))
            const airTotal = Object.keys(this.byCategory).filter(c => !PINNED_CATS.includes(c) && c !== SEA).reduce((sum, cat) => sum + pending(this.byCategory, cat), 0)
            const sea = cats.map(cat => ({ id: 'sea:' + cat, label: this.catLabel(cat), count: pending(this.bySeaCategory, cat) }))
            return [
                { id: 'root', label: this.$tp('Air Freight'), count: airTotal, children: air },
                { id: 'sea', label: this.$tp('Sea Freight'), count: pending(this.byCategory, SEA), children: sea }
            ]
        },
        // the tree opens this parent (a cached array: the tree reacts to a new one)
        expandedKeys() {
            return [this.expandedRoot]
        },
        // a SKU / order no / tracking search is on: the list is its results
        // from every list (runSearch)
        searching() {
            return !!this.codeQuery
        },
        // what the list shows: 空运 (all of it, or a tab), 海运 (all of it, or a tab), or a pinned list
        // (while searching: the list a search goes back to)
        listTitle() {
            if (!this.activeCategory) return this.$tp('Air Freight')
            if (this.activeCategory === SEA) return this.activeSeaCat ? `${this.$tp('Sea Freight')} › ${this.catLabel(this.activeSeaCat)}` : this.$tp('Sea Freight')
            return this.catLabel(this.activeCategory)
        },
        canEither() {
            return this.can('spp:order:create') || this.can('spp:order:supply')
        },
        // Adding lines (Add Item, Order New Product): iMobile, or the parts
        // supplier (spp:order:add, 2026-10-07) — who can't raise Special Orders.
        canAdd() {
            return this.can('spp:order:create') || this.can('spp:order:add')
        },
        canSpecial() {
            return this.can('spp:order:create')
        },
        newTypes() {
            return this.canSpecial ? NEW_TYPES : NEW_TYPES.filter(t => t.category !== 'Special Order')
        },
        editable() {
            return !!this.detail && this.detail.status === 'pending' && this.can('spp:order:create')
        },
        categoryOptions() {
            return this.categories.length ? this.categories : CATEGORIES
        },
        // a phone's dialogs: tighter padding, wrapping footer
        mDlg() {
            return this.isMobile ? 'spp-dlg-m' : ''
        },
        isPinned() {
            return PINNED_CATS.includes(this.activeCategory)
        },
        boardMode() {
            return this.isPinned && this.pinView === 'board'
        },
        isSpecial() {
            return this.newForm.category === 'Special Order'
        },
        isSpecialDetail() {
            return !!this.detail && (this.detail.category === 'Special Order' || (this.editable && this.detailForm.category === 'Special Order'))
        },
        // a Special Order's name: correctable while the line is still open
        nameEditable() {
            return this.isSpecialDetail && this.can('spp:order:create') && !['received', 'cancelled'].includes(this.detail.status)
        },
        // whether it needs a quote first: changeable while it still waits
        quoteEditable() {
            return this.isSpecialDetail && this.can('spp:order:create') && ['pending', 'shortage'].includes(this.detail.status) && !this.detail.confirmed
        },
        // any open line can be marked urgent (2026-10-29)
        urgentEditable() {
            return !!this.detail && this.canUrgent(this.detail)
        }
    },
    created() {
        // ?search=SP-xxxxx (from Order Dispatch, 2026-10-14): the line, whatever its status
        // (and, as any search since 2026-12-11, whatever its list)
        const q = this.$route && this.$route.query && this.$route.query.search
        if (q) { this.codeSearch = this.codeQuery = String(q); this.openOnly = false }
        // ?open=<id>: activated() (which follows) loads the right list for it
        if (!(this.$route && this.$route.query && this.$route.query.open)) this.load()
    },
    // Coming back to the tab (kept alive by the tags bar) — e.g. from Order
    // Batches after placing lines — must show fresh data.
    mounted() {
        this.onResize()
        window.addEventListener('resize', this.onResize)
        // A narrow window starts with the category tree folded away.
        if (window.innerWidth < 1200) {
            const t = this.$refs.treeRef
            if (t && !t.collapsed && typeof t.toggleCollapsed === 'function') t.toggleCollapsed()
        }
    },
    beforeDestroy() {
        window.removeEventListener('resize', this.onResize)
    },
    activated() {
        const q = this.$route && this.$route.query && this.$route.query.search
        if (q && q !== this.codeQuery) {
            this.codeSearch = this.codeQuery = String(q)
            this.activeStatus = ''
            this.activeSupplier = ''
            this.openOnly = false
            this.markTree()
        }
        // ?open=<line id> (Stock Monitoring's item drawer): that line's list + its details
        if (this.$route && this.$route.query && this.$route.query.open) { this.openFromRoute(); return }
        this.load()
        this.$nextTick(this.fitTable)
    },
    methods: {
        fmtDay, fmtWhen, yuan, dhlLink, zohoLink, detailText,
        // ── Fit the screen ─────────────────────────────────────────
        onResize() {
            this.compact = window.innerWidth < 1440
            this.isMobile = window.innerWidth < 768
            this.$nextTick(this.fitTable)
        },
        // The table takes the room under the header rows down to the pager.
        fitTable() {
            const el = this.$refs.table && this.$refs.table.$el
            if (!el) return
            const top = el.getBoundingClientRect().top
            this.tableHeight = Math.max(200, Math.floor(window.innerHeight - top - 60))
        },
        // The tree panel animates its width; the table re-measures after it.
        onTreeToggle() {
            setTimeout(() => { this.fitTable(); this.$refs.table && this.$refs.table.doLayout() }, 350)
        },
        can(p) {
            return hasPermission(this.$store.getters.permissions, p)
        },
        // Category names are stored in English (the register's words); the
        // page shows them in the app language.
        // a category's name; 海运 reads "Sea Freight" in English (2026-11-19)
        catLabel(c) {
            if (c === SEA) return this.$tp('Sea Freight')
            return c ? this.$tp(c) : '—'
        },
        // A Special Order's chip: the account that raised it ('' for lines
        // imported from the Tencent sheet — no account behind those)
        specialBy(row) {
            return row.category === 'Special Order' && row.source !== 'tencent' ? row.createdBy || '' : ''
        },
        // the status a row is shown with — Remainder for a short-shipment remainder
        shownStatus(r) {
            return shownStatus(r)
        },
        statusLabel(v) {
            const m = STATUS_META[v]
            return m ? this.$tp(m.label) : v
        },
        statusStyle(v) {
            const m = STATUS_META[v]
            return m ? { color: m.color, background: m.bg } : {}
        },
        actionLabel(a) {
            return this.$tp(ACTION_LABELS[a] || a)
        },
        // A remainder's first entry (user ask 2026-12-02): the original line's
        // ordered and shipped quantity, the batch, and what was carried over.
        isSplitEntry(h) {
            return !!h && h.action === 'created' && !!h.detail && !!h.detail.splitFrom && h.detail.originalOrderQty != null
        },
        histText(h) {
            const d = h.detail || {}
            if (!this.isSplitEntry(h)) return detailText(d)
            const p = { from: d.splitFrom, ordered: d.originalOrderQty, shipped: d.shippedQty, batch: d.batchNo, left: d.orderQty }
            return d.batchNo
                ? this.$tp('Remainder of {from}: ordered {ordered}, shipped {shipped} on {batch}, {left} left', p)
                : this.$tp('Remainder of {from}: ordered {ordered}, shipped {shipped}, {left} left', p)
        },
        msg(e, fallback) {
            return (e && (e.message || (e.response && e.response.data && e.response.data.message))) || fallback
        },
        // ── Loading ────────────────────────────────────────────────
        // The tree's pick as the list's filter: 空运 = every category but the
        // pinned ones and 海运; a 空运 tab = its category; 海运, or one of its
        // tabs (its lines of that item category); a pinned list. A search
        // looks through every list (user ask 2026-12-11): no category at all.
        listFilter() {
            if (this.searching) return {}
            if (!this.activeCategory) return { excludeCategory: [...PINNED_CATS, SEA].join(',') }
            return { category: this.activeCategory, seaCategory: this.activeCategory === SEA && this.activeSeaCat ? this.activeSeaCat : undefined }
        },
        async load() {
            if (this.boardMode) return this.loadBoard()
            this.loading = true
            try {
                const r = await listOrders({
                    page: this.page,
                    pageSize: this.pageSize,
                    ...this.listFilter(),
                    status: this.activeStatus || undefined,
                    // Pending and Remainder counted / filtered apart
                    splitRemainder: 1,
                    supplier: this.activeSupplier || undefined,
                    open: (!this.activeStatus && this.openOnly) ? 1 : undefined,
                    ...this.searchParams()
                })
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.rows = r.rows || []
                this.total = r.total || 0
                this.byStatus = r.byStatus || {}
                this.byCategory = r.byCategory || {}
                this.bySeaCategory = r.bySeaCategory || {}
                this.categories = r.categories || []
                this.suppliers = r.suppliers || []
                if (!this.treeInit) {
                    this.treeInit = true
                    this.markTree()
                }
            } catch (e) {
                this.$message.error(this.msg(e, this.$tp('Failed to load purchase orders')))
            } finally {
                this.loading = false
            }
        },
        reload() { this.page = 1; this.load() },
        // The stage board: every open line of the pinned list (oldest first)
        // and the latest received ones; the counts come along as usual.
        async loadBoard() {
            const category = this.activeCategory
            this.loading = true
            try {
                const [open, done] = await Promise.all([
                    listOrders({ category, open: 1, page: 1, pageSize: BOARD_OPEN, sort: 'oldest', splitRemainder: 1 }),
                    listOrders({ category, status: 'received', page: 1, pageSize: BOARD_RECEIVED, sort: 'received', splitRemainder: 1 })
                ])
                for (const r of [open, done]) if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                if (category !== this.activeCategory) return
                this.boardRows = [...(open.rows || []), ...(done.rows || [])]
                this.boardCapped = (open.total || 0) > (open.rows || []).length
                this.byStatus = open.byStatus || {}
                this.byCategory = open.byCategory || {}
                this.bySeaCategory = open.bySeaCategory || {}
                this.categories = open.categories || []
                this.suppliers = open.suppliers || []
                this.treeInit = true
            } catch (e) {
                this.$message.error(this.msg(e, this.$tp('Failed to load purchase orders')))
            } finally {
                this.loading = false
            }
        },
        onPinView() {
            this.reload()
        },
        // The board's buttons run the page's own actions.
        onBoardAction(key, row) {
            const run = {
                detail: this.openDetail, label: this.printLineLabels, quote: this.openQuote, confirm: this.confirm,
                place: this.openPlace, shortage: this.markShortage, cancel: this.cancel, reopen: this.reopen,
                toConfirm: this.toConfirm, price: this.promptPrice, zoho: this.openZohoCreate, complete: this.openComplete,
                urgent: this.toggleUrgent
            }[key]
            if (run) run(row)
        },
        // ── Urgent (any open line, 2026-10-29) ─────────────────────
        canUrgent(row) {
            return !!row && OPEN_STATUSES.includes(row.status) && this.can('spp:order:create')
        },
        // open urgent lines: highlighted (the server puts the PENDING ones first, 2026-11-24)
        rowClass({ row }) {
            return row.urgent && OPEN_STATUSES.includes(row.status) ? 'spp-row-urgent' : ''
        },
        async toggleUrgent(row) {
            try {
                const r = await updateOrder(row._id, { urgent: !row.urgent })
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.$message.success(row.urgent ? this.$tp('No longer urgent') : this.$tp('Marked urgent'))
                this.load()
            } catch (e) {
                this.$message.error(this.msg(e, this.$tp('Failed to save')))
            }
        },
        onStatusChange() {
            if (this.activeStatus === 'received' || this.activeStatus === 'cancelled') this.openOnly = false
            this.reload()
        },
        toggleStatus(v) {
            this.activeStatus = this.activeStatus === v ? '' : v
            this.onStatusChange()
        },
        resetFilters() {
            this.activeStatus = ''
            this.activeSupplier = ''
            this.search = ''
            this.endSearch(false)
            this.openOnly = true
            this.reload()
        },
        // ── Search: two boxes (user ask 2026-12-16) ────────────────
        // `code` = the SKU / order no / tracking box (applied on Enter, over
        // every list); `search` = the keyword box (product, supplier, note…),
        // over the list shown — or, while a code search is on, its results.
        searchParams() {
            const kw = String(this.search || '').trim()
            return { code: this.codeQuery || undefined, search: kw || undefined }
        },
        // The SKU / order no / tracking box (every list since 2026-12-11):
        // Enter searches all categories, 海运 and the pinned lists, whatever
        // the status or supplier: those filters are cleared and received /
        // cancelled lines count too. A status, supplier or keyword picked
        // afterwards narrows the results. Picking a list (tree, pins, phone
        // strip), Reset, clearing the box or "Back to" ends the search and
        // shows the list the user was on. The keyword box stays as typed.
        runSearch() {
            const q = String(this.codeSearch || '').trim()
            if (!q) return this.endSearch(true)
            this.codeSearch = q
            this.codeQuery = q
            this.activeStatus = ''
            this.activeSupplier = ''
            this.openOnly = false
            this.dropRouteSearch()
            this.markTree()
            this.reload()
        },
        endSearch(reload) {
            const was = this.searching
            this.codeSearch = ''
            this.codeQuery = ''
            this.dropRouteSearch()
            if (!was) return
            this.openOnly = true
            this.markTree()
            if (reload) this.reload()
        },
        // ?search=… (Order Dispatch's links) would come back when the tab is
        // re-opened (activated): the box is the search from now on
        dropRouteSearch() {
            if (!(this.$route && this.$route.query && this.$route.query.search)) return
            const { search, ...rest } = this.$route.query
            this.$router.replace({ query: rest }).catch(() => {})
        },
        // the tree node of the list shown: none while searching or on a pinned list
        treeKey() {
            if (this.searching || PINNED_CATS.includes(this.activeCategory)) return null
            if (this.activeCategory === SEA) return this.activeSeaCat ? 'sea:' + this.activeSeaCat : 'sea'
            return this.activeCategory || 'root'
        },
        markTree() {
            this.$nextTick(() => {
                const t = this.$refs.treeRef
                if (t && t.setCurrentKey) t.setCurrentKey(this.treeKey())
            })
        },
        // 'root' = 空运, 'sea' = 海运, 'sea:<category>' = a tab under 海运, else a tab under 空运
        onNodeClick(data) {
            this.endSearch(false)
            const id = data.id
            this.activeSeaCat = String(id).startsWith('sea:') ? String(id).slice(4) : ''
            this.activeCategory = id === 'root' ? '' : (id === 'sea' || this.activeSeaCat) ? SEA : id
            this.expandedRoot = this.activeCategory === SEA ? 'sea' : 'root'
            this.reload()
        },
        // a parent opened by its arrow: remember it (the tree closes the other one)
        onTreeExpand(data) {
            if (data && (data.id === 'root' || data.id === 'sea')) this.expandedRoot = data.id
        },
        // A pinned channel: its own list; the tree shows nothing selected.
        openPin(category) {
            this.endSearch(false)
            this.activeCategory = category
            this.activeSeaCat = ''
            if (this.$refs.treeRef && this.$refs.treeRef.setCurrentKey) this.$refs.treeRef.setCurrentKey(null)
            this.reload()
        },
        pendingOf(category) {
            return (this.byCategory[category] && this.byCategory[category].pending) || 0
        },
        // the tree node the list shows ('root' 空运, 'sea' 海运, 'sea:<cat>', or a 空运 tab)
        isNodeOn(id) {
            if (this.searching) return false
            if (id === 'root') return !this.activeCategory
            if (id === 'sea') return this.activeCategory === SEA && !this.activeSeaCat
            if (String(id).startsWith('sea:')) return this.activeCategory === SEA && this.activeSeaCat === String(id).slice(4)
            return this.activeCategory === id
        },
        onPage(p) { this.page = p; this.load() },
        // phone: a chip in the list strip (the tree's job on a big screen) — a
        // pinned list, or a tree node's id ('' = 空运)
        pickList(id) {
            if (PINNED_CATS.includes(id)) this.openPin(id)
            else {
                this.onNodeClick({ id: id || 'root' })
                if (this.$refs.treeRef && this.$refs.treeRef.setCurrentKey) this.$refs.treeRef.setCurrentKey(id || 'root')
            }
            this.$nextTick(() => {
                const el = this.$refs.mlists && this.$refs.mlists.querySelector('.spp-mchip.on')
                if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest', inline: 'center' })
            })
        },
        dlgWidth(w) {
            return this.isMobile ? '94%' : w
        },
        onSize(s) { this.pageSize = s; this.reload() },
        // A New Product / Special Order line waits for its quote (then To
        // Confirm, then Confirmed) before it can be ordered — the backend's awaitsQuote.
        awaitsQuote(row) {
            return needsQuote(row)
        },
        // ── Order New Product ──────────────────────────────────────
        openNewProduct() {
            this.clearNewFiles()
            this.newForm = blankNew(this.activeCategory === 'Special Order' && this.canSpecial ? 'Special Order' : 'New Product')
            this.newAdded = []
            this.newVisible = true
        },
        focusNewName() {
            const r = this.$refs.newName
            if (r && r.focus) r.focus()
        },
        // el-upload keeps the picked files (nothing uploads until the line exists)
        onNewFiles(file, fileList) {
            this.newFiles = fileList.slice()
        },
        onNewExceed() {
            this.$message.warning(this.$tp('At most {n} photos', { n: MAX_IMAGES }))
        },
        previewNewFile(file) {
            if (file && file.url) window.open(file.url, '_blank')
        },
        // A screenshot pasted into the dialog (Ctrl+V) is added as a photo.
        onNewPaste(e) {
            const files = Array.from((e.clipboardData && e.clipboardData.files) || []).filter(x => /^image\//i.test(x.type))
            if (!files.length) return
            e.preventDefault()
            const room = MAX_IMAGES - this.newFiles.length
            if (room <= 0) { this.onNewExceed(); return }
            const stamp = Date.now()
            const added = files.slice(0, room).map((raw, i) => ({
                uid: stamp + i, status: 'ready', raw, url: URL.createObjectURL(raw),
                name: raw.name && raw.name !== 'image.png' ? raw.name : `screenshot-${stamp + i}.png`
            }))
            this.newFiles = [...this.newFiles, ...added]
            if (files.length > room) this.onNewExceed()
        },
        clearNewFiles() {
            for (const x of this.newFiles) { if (x.url && x.url.startsWith('blob:')) { try { URL.revokeObjectURL(x.url) } catch (e) { /* ignore */ } } }
            this.newFiles = []
        },
        // `again`: keep the dialog open for the next product.
        async submitNewProduct(again) {
            if (this.newSaving) return
            const f = this.newForm
            const productName = (f.productName || '').trim()
            const orderQty = Number(f.orderQty)
            if (!productName) { this.$message.warning(this.$tp('Enter the product name')); this.focusNewName(); return }
            if (!Number.isInteger(orderQty) || orderQty < 1) { this.$message.warning(this.$tp('Quantity must be a positive number')); return }
            const category = f.category === 'Special Order' ? 'Special Order' : 'New Product'
            const line = { productName, orderQty, category, note: (f.note || '').trim() }
            if (category === 'Special Order') { line.requestedFor = (f.requestedFor || '').trim(); line.urgent = !!f.urgent; line.needsQuote = !!f.needsQuote }
            this.newSaving = again ? 'again' : 'close'
            try {
                const r = await createOrders([line])
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                const no = (r.orderNos || [])[0] || ''
                const id = (r.ids || [])[0]
                // the photos go onto the new line, one at a time
                const files = this.newFiles.filter(x => x.raw)
                let failed = 0
                for (const x of files) {
                    try {
                        if (!id) throw new Error('no id')
                        const fd = new FormData()
                        fd.append('image', x.raw, x.name)
                        const u = await uploadOrderImage(id, fd)
                        if (!u || u.success === false) throw new Error('Failed')
                    } catch (e) { failed++ }
                }
                if (failed) this.$message.warning(this.$tp('{no} created, but {n} photo(s) did not upload — add them from its details', { no, n: failed }))
                else this.$message.success(this.$tp('{no} created — waiting for a quote', { no }))
                // show that list behind the dialog
                this.openPin(category)
                if (again) {
                    this.newAdded.unshift({ no, name: productName, qty: orderQty, category, requestedFor: line.requestedFor || '', urgent: !!line.urgent, photos: files.length - failed })
                    this.clearNewFiles()
                    // the list and who it is for stay for the next one
                    this.newForm = { ...blankNew(category), requestedFor: f.requestedFor || '', needsQuote: !!f.needsQuote }
                    this.$nextTick(this.focusNewName)
                } else {
                    this.newVisible = false
                }
            } catch (e) {
                this.$message.error(this.msg(e, this.$tp('Failed to create the order')))
            } finally {
                this.newSaving = ''
            }
        },
        // ── Place / quote / shortage / cancel / reopen ─────────────
        openPlace(row) {
            this.placeRow = row
            this.placeForm = { supplier: row.supplier || '', unitPrice: row.unitPrice != null ? row.unitPrice : (row.quotedPrice != null ? row.quotedPrice : undefined) }
            this.placeVisible = true
        },
        async submitPlace() {
            if (!this.placeForm.supplier) { this.$message.warning(this.$tp('Supplier is required')); return }
            this.placing = true
            try {
                const r = await placeOrder(this.placeRow._id, { supplier: this.placeForm.supplier, unitPrice: this.placeForm.unitPrice })
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.$message.success(this.$tp('{no} placed with {supplier}', { no: this.placeRow.orderNo, supplier: this.placeForm.supplier }))
                this.placeVisible = false
                this.load()
            } catch (e) {
                this.$message.error(this.msg(e, this.$tp('Failed to place the order')))
            } finally {
                this.placing = false
            }
        },
        // ── Export ─────────────────────────────────────────────────
        // The current tab (category, status / supplier / search filters, open
        // toggle) as an Excel sheet — every page of it.
        async exportList() {
            this.exporting = true
            try {
                const base = {
                    ...this.listFilter(),
                    status: this.activeStatus || undefined,
                    splitRemainder: 1,
                    supplier: this.activeSupplier || undefined,
                    open: (!this.activeStatus && this.openOnly) ? 1 : undefined,
                    ...this.searchParams(),
                    sort: 'oldest',
                    pageSize: 200
                }
                const all = []
                for (let page = 1; page <= 50; page++) {
                    const r = await listOrders({ ...base, page })
                    if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                    all.push(...(r.rows || []))
                    if (all.length >= (r.total || 0) || !(r.rows || []).length) break
                }
                if (!all.length) { this.$message.info(this.$tp('Nothing to export')); return }
                const t = k => this.$tp(k)
                const data = all.map(r => ({
                    [t('Date')]: fmtDay(r.createdAt),
                    ['SKU']: r.sku || '',
                    [t('Product')]: r.productName || '',
                    [t('Category')]: this.catLabel(r.category),
                    [t('Qty')]: r.orderQty,
                    [t('Unit Price')]: r.unitPrice != null ? r.unitPrice : (r.quotedPrice != null ? r.quotedPrice : ''),
                    [t('Supplier')]: r.supplier || '',
                    [t('Status')]: this.statusLabel(shownStatus(r)),
                    [t('Ordered')]: fmtWhen(r.orderedAt) === '—' ? '' : fmtWhen(r.orderedAt),
                    [t('Shipped Qty')]: r.shippedQty != null ? r.shippedQty : '',
                    [t('Batch')]: r.batchNo || '',
                    [t('Tracking')]: r.tracking || '',
                    [t('Received')]: fmtDay(r.receivedAt) === '—' ? '' : fmtDay(r.receivedAt),
                    [t('Note')]: r.note || ''
                }))
                const ws = XLSX.utils.json_to_sheet(data)
                ws['!cols'] = [10, 10, 60, 14, 6, 10, 12, 10, 16, 10, 10, 16, 10, 30].map(w => ({ wch: w }))
                const wb = XLSX.utils.book_new()
                const sheet = this.listTitle.replace(/[\\/?*[\]:›]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 30)
                XLSX.utils.book_append_sheet(wb, ws, sheet)
                XLSX.writeFile(wb, `${t('Purchase Orders')} - ${sheet} - ${fmtDay(new Date().toISOString())}.xlsx`)
            } catch (e) {
                this.$message.error(this.msg(e, this.$tp('Export failed')))
            } finally {
                this.exporting = false
            }
        },
        openQuote(row) {
            this.quoteRow = row
            // a New Product awaiting its quote always goes to To Confirm with it
            this.quoteForm = { unitPrice: row.quotedPrice != null ? row.quotedPrice : undefined, toConfirm: this.awaitsQuote(row), note: '' }
            this.quoteVisible = true
        },
        async submitQuote() {
            const v = Number(this.quoteForm.unitPrice)
            if (this.quoteForm.unitPrice === undefined || this.quoteForm.unitPrice === '' || isNaN(v) || v < 0) {
                this.$message.warning(this.$tp('Enter a unit price of 0 or more')); return
            }
            this.quoting = true
            try {
                const park = this.quoteForm.toConfirm && this.quoteRow.status !== 'toConfirm'
                const r = await quoteOrder(this.quoteRow._id, { unitPrice: v, toConfirm: park, note: park ? this.quoteForm.note : '' })
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.$message.success(park ? this.$tp('{no} quoted and parked in To Confirm', { no: this.quoteRow.orderNo }) : this.$tp('Quote saved'))
                this.quoteVisible = false
                this.load()
            } catch (e) {
                this.$message.error(this.msg(e, this.$tp('Failed to save the quote')))
            } finally {
                this.quoting = false
            }
        },
        // 待确认: parked for a decision — the note says what needs confirming.
        async toConfirm(row) {
            let note = ''
            try {
                const r = await this.$prompt(this.$tp('Move {no} to To Confirm? Say what needs confirming.', { no: row.orderNo }),
                    this.$tp('To Confirm'), {
                        customClass: 'spp-msgbox', confirmButtonText: this.$tp('Move to To Confirm'), cancelButtonText: this.$tp('Cancel'), inputType: 'textarea',
                        inputPlaceholder: this.$tp('What needs confirming?'),
                        inputValidator: v => (v && v.trim() ? true : this.$tp('A note is required'))
                    })
                note = (r && r.value) || ''
            } catch (e) { return }
            try {
                const r = await toConfirmOrder(row._id, note.trim())
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.$message.success(this.$tp('{no} is now To Confirm', { no: row.orderNo }))
                this.load()
            } catch (e) {
                this.$message.error(this.msg(e, this.$tp('Failed to update the order')))
            }
        },
        confirmedTitle(c) {
            return [c.question ? 'Q: ' + c.question : '', c.answer ? 'A: ' + c.answer : '', fmtWhen(c.at) + (c.by ? ' · ' + c.by : '')].filter(Boolean).join('\n')
        },
        // Decision made: back to Pending, marked Confirmed (the user's rule).
        async confirm(row) {
            let note = ''
            try {
                const r = await this.$prompt(this.$tp('Confirm {no}? It goes back to Pending, marked Confirmed.', { no: row.orderNo }),
                    this.$tp('Confirm'), { customClass: 'spp-msgbox', confirmButtonText: this.$tp('Confirm'), cancelButtonText: this.$tp('Cancel'), inputPlaceholder: this.$tp('Optional') })
                note = (r && r.value) || ''
            } catch (e) { return }
            try {
                const r = await confirmOrder(row._id, note)
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.$message.success(this.$tp('{no} confirmed — back to Pending', { no: row.orderNo }))
                this.load()
            } catch (e) {
                this.$message.error(this.msg(e, this.$tp('Failed to update the order')))
            }
        },
        async markShortage(row) {
            let note = ''
            try {
                const r = await this.$prompt(this.$tp('Mark {no} as shortage? Add a note for iMobile if you like.', { no: row.orderNo }),
                    this.$tp('Shortage'), { customClass: 'spp-msgbox', confirmButtonText: this.$tp('Confirm'), cancelButtonText: this.$tp('Cancel'), inputPlaceholder: this.$tp('Optional') })
                note = (r && r.value) || ''
            } catch (e) { return }
            try {
                const r = await shortageOrder(row._id, note)
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.$message.success(this.$tp('{no} marked as shortage', { no: row.orderNo }))
                this.load()
            } catch (e) {
                this.$message.error(this.msg(e, this.$tp('Failed to update the order')))
            }
        },
        async cancel(row) {
            try {
                await this.$confirm(this.$tp('Cancel {no}? It can be reopened later.', { no: row.orderNo }), this.$tp('Cancel order'),
                    { type: 'warning', customClass: 'spp-msgbox', confirmButtonText: this.$tp('Cancel order'), cancelButtonText: this.$tp('Keep') })
            } catch (e) { return }
            try {
                const r = await cancelOrder(row._id)
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.$message.success(this.$tp('{no} cancelled', { no: row.orderNo }))
                this.load()
            } catch (e) {
                this.$message.error(this.msg(e, this.$tp('Failed to update the order')))
            }
        },
        // ── Mark as completed (user ask 2026-10-13): sent and received outside
        // the system → closes as received, no batch, under Received ──
        openComplete(row) {
            this.completeRow = row
            this.completeForm = { receivedAt: todayYmd(), note: '' }
            this.completeVisible = true
        },
        async submitComplete() {
            const row = this.completeRow
            if (!row) return
            this.completeSaving = true
            try {
                const r = await completeOrder(row._id, { receivedAt: this.completeForm.receivedAt, note: this.completeForm.note })
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.$message.success(this.$tp('{no} marked as completed — it is under Received', { no: row.orderNo }))
                for (const w of r.warnings || []) this.$message.warning(w)
                this.completeVisible = false
                this.load()
            } catch (e) {
                this.$message.error(this.msg(e, this.$tp('Failed to update the order')))
            } finally {
                this.completeSaving = false
            }
        },
        async reopen(row) {
            try {
                const r = await reopenOrder(row._id)
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.$message.success(this.$tp('{no} is pending again', { no: row.orderNo }))
                this.load()
            } catch (e) {
                this.$message.error(this.msg(e, this.$tp('Failed to update the order')))
            }
        },
        // ── 空运 ↔ 海运 (user ask 2026-12-02) ──────────────────────
        // A line still waiting to ship moves to the other kind of batch; the
        // channels (Special Order, New Product, Warranty) ship by air and stay.
        isSeaLine(row) {
            return !!row && row.category === SEA
        },
        canSwitchFreight(row) {
            return this.canEither && ['pending', 'toConfirm', 'ordered', 'shortage'].includes(row.status) &&
                (this.isSeaLine(row) || !CHANNELS.includes(row.category))
        },
        async switchFreight(row) {
            const toSea = !this.isSeaLine(row)
            const kind = toSea ? this.$tp('Sea Freight') : this.$tp('Air Freight')
            try {
                await this.$confirm(this.$tp('Move {no} to {kind}?', { no: row.orderNo, kind }), { type: 'info', confirmButtonText: this.$tp('Move'), cancelButtonText: this.$tp('Cancel') })
            } catch (e) { return }
            try {
                const r = await switchOrderFreight(row._id, toSea ? 'sea' : 'air')
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.$message.success(this.$tp('{no} moved to {kind}', { no: row.orderNo, kind }))
                this.load()
            } catch (e) {
                this.$message.error(this.msg(e, this.$tp('Failed to update the order')))
            }
        },
        // ── Inline unit price (ordered lines) ─────────────────────
        canPrice(row) {
            return this.can('spp:order:supply') && row.status === 'ordered'
        },
        startPriceEdit(row) {
            const p = row.unitPrice != null ? row.unitPrice : row.quotedPrice
            this.priceEdit = { id: row._id, value: p == null ? undefined : p }
        },
        cancelPriceEdit() {
            this.priceEdit = { id: null, value: undefined }
        },
        // Enter: blur first so el-input-number commits, then save.
        priceEnter(evt, row) {
            if (evt && evt.target) evt.target.blur()
            this.$nextTick(() => this.savePrice(row))
        },
        async savePrice(row) {
            if (this.priceEdit.id !== row._id) return
            const v = Number(this.priceEdit.value)
            if (this.priceEdit.value == null || this.priceEdit.value === '' || isNaN(v) || v < 0) {
                this.$message.warning(this.$tp('Enter a unit price of 0 or more')); return
            }
            const price = Math.round(v * 100) / 100
            if (price === row.unitPrice) { this.cancelPriceEdit(); return }
            this.priceSaving = true
            try {
                const r = await priceOrder(row._id, price)
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.$set(row, 'unitPrice', r.unitPrice)
                this.$set(row, 'lineTotal', r.lineTotal)
                this.$message.success(this.$tp('Price saved'))
                this.cancelPriceEdit()
            } catch (e) {
                this.$message.error(this.msg(e, this.$tp('Failed to save the prices')))
            } finally {
                this.priceSaving = false
            }
        },
        // The cards' "Set unit price" (the table edits it inline).
        async promptPrice(row) {
            const cur = row.unitPrice != null ? row.unitPrice : row.quotedPrice
            let v
            try {
                const r = await this.$prompt(this.$tp('Unit price for {no} (¥)', { no: row.orderNo }), this.$tp('Unit Price'), {
                    customClass: 'spp-msgbox', inputValue: cur == null ? '' : String(cur), inputType: 'number', inputPlaceholder: '0.00',
                    inputValidator: x => (x !== '' && x != null && !isNaN(Number(x)) && Number(x) >= 0) || this.$tp('Enter a unit price of 0 or more'),
                    confirmButtonText: this.$tp('Save'), cancelButtonText: this.$tp('Cancel')
                })
                v = Number(r.value)
            } catch (e) { return }
            const price = Math.round(v * 100) / 100
            if (price === row.unitPrice) return
            try {
                const r = await priceOrder(row._id, price)
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.$set(row, 'unitPrice', r.unitPrice)
                this.$set(row, 'lineTotal', r.lineTotal)
                this.$message.success(this.$tp('Price saved'))
            } catch (e) {
                this.$message.error(this.msg(e, this.$tp('Failed to save the prices')))
            }
        },
        // ── Part labels ────────────────────────────────────────────
        // ONE label (user ask 2026-09-30): the copies are set in the
        // printer dialog.
        async printLineLabels(row) {
            this.cleanupLabels()
            this.labelMulti = false
            this.labelSel = null
            this.labelHasBs = false
            this.labelHasOscar = false
            try {
                // a Special Order (user ask 2026-10-20): its SP- number as a QR code — what
                // Dispatch Batches scans — the item name and the date code; no user name
                // (user 2026-11-28)
                if (row.category === 'Special Order') {
                    this.labelOscar = false // the part labels' sizes and orientation
                    const sline = { orderNo: row.orderNo, name: row.productName || '' }
                    const build = () => buildSpecialOrderLabelPdf(sline, 1)
                    this.labelBuild = build
                    this.labelFileName = `label_${String(row.orderNo).replace(/[^a-z0-9-]/gi, '')}.pdf`
                    this.labelUrl = build().output('bloburl') + '#toolbar=0'
                    this.labelTitle = this.$tp('Label') + ' — ' + row.orderNo
                    this.labelVisible = true
                    return
                }
                // ordered for Oscar Mobile: the Order Dispatch label set (item ×2 + supplier card)
                if (row.forCustomer === 'OSCAR') {
                    // the description under the label-name rule (user 2026-10-14)
                    const [named] = await withLabelNames([row])
                    const args = this.oscarLabelArgs(named)
                    const oline = args.line
                    if (!args.record.faultyCodePrefix) this.$message.warning(this.$tp('No return-code prefix on the dispatch record — the supplier card is left out'))
                    // args again per build: the OSCAR size may be switched in the preview
                    const build = () => appendOscarLabelsToDoc(null, this.oscarLabelArgs(named), 1)
                    this.labelBuild = build
                    this.labelFileName = `oscar_${String(oline.sku || row.orderNo).replace(/[^a-z0-9-]/gi, '')}.pdf`
                    this.labelUrl = build().output('bloburl') + '#toolbar=0'
                    this.labelTitle = this.$tp('Labels') + ' — OSCAR · ' + (oline.sku || row.productName)
                    this.labelOscar = true
                    this.labelHasOscar = true
                    this.labelVisible = true
                    return
                }
                // ordered for another customer from Order Dispatch (Best Sourcing, 2026-10-19):
                // the Order Dispatch label — their description and barcode, their PO number, today.
                // The description under the label-name rule too (user 2026-10-20: every label
                // printed from Purchase Order follows it)
                const cdr = row.dispatchRef || {}
                if (this.isCustomerLabel(row)) {
                    const [named] = await withLabelNames([row])
                    const args = this.customerLabelArgs(named)
                    const cline = args.line
                    // args again per build: the Best Sourcing size may be switched in the preview
                    const build = () => appendDispatchLabelsToDoc(null, this.customerLabelArgs(named), 1)
                    this.labelBuild = build
                    this.labelFileName = `label_${String(cdr.invoiceNumber || row.orderNo).replace(/[^a-z0-9-]/gi, '')}_${cline.sku}.pdf`
                    this.labelUrl = build().output('bloburl') + '#toolbar=0'
                    this.labelTitle = this.$tp('Label') + ' — ' + row.forCustomer + ' · ' + cline.sku
                    this.labelOscar = true // a fixed-size label: no size / orientation choice
                    this.labelHasBs = isBestSourcingCustomer(args.record.customerName)
                    this.labelVisible = true
                    return
                }
                this.labelOscar = false
                const [line] = await withLabelNames([row])
                const build = () => buildSppLineLabelsPdf(line, 1)
                this.labelBuild = build
                this.labelFileName = sppLabelFileName({ batchNo: row.orderNo }, row)
                this.labelUrl = build().output('bloburl') + '#toolbar=0'
                this.labelTitle = this.$tp('Label') + ' — ' + (row.sku || row.productName)
                this.labelVisible = true
            } catch (e) {
                this.$message.error(this.$tp('Could not build the labels'))
            }
        },
        // Oscar's label set for a line (one from withLabelNames): their SKU, the
        // description under the label-name rule, the return-code prefix, the
        // item labels' size (100 × 50 / 60 × 40)
        oscarLabelArgs(named) {
            const dr = named.dispatchRef || {}
            return {
                record: { faultyCodePrefix: dr.faultyCodePrefix || '' },
                line: { sku: dr.customerSku || named.sku, description: named.customerLabelName || named.labelName || named.productName },
                size: this.oscarLabelSize
            }
        },
        // ordered for another customer from Order Dispatch (Best Sourcing): their label
        isCustomerLabel(row) {
            return !!row && !!row.forCustomer && row.forCustomer !== 'OSCAR' && !!(row.dispatchRef || {}).customerSku
        },
        customerLabelArgs(named) {
            const cdr = named.dispatchRef || {}
            return {
                // the customer picks the label size (Best Sourcing 100 × 50 or 70 × 40: bsSize)
                record: { invoiceNumber: cdr.invoiceNumber || '', customerName: cdr.customerName || named.forCustomer || '' },
                batch: { at: new Date() },
                line: { sku: cdr.customerSku, description: named.customerLabelName || named.labelName || cdr.customerDescription || named.productName },
                bsSize: this.bsLabelSize
            }
        },
        // ── Ticked lines' labels together (user ask 2026-11-04) ────
        onSelect(sel) {
            this.selected = sel
        },
        // a click anywhere on a row ticks / unticks it (user ask 2026-11-04) — not on
        // its buttons, links, the price editor or the photos, nor after dragging to
        // select text (copying a SKU). The click's path as it was dispatched: a
        // handler lower down (the unit price → its editor) may already have
        // re-rendered the cell, leaving event.target detached.
        onRowClick(row, column, event) {
            const path = (event && event.composedPath && event.composedPath()) || []
            if (path.some(el => el && el.matches && el.matches(ROW_CLICK_SKIP))) return
            const s = window.getSelection && window.getSelection()
            if (s && String(s).trim()) return
            if (this.$refs.table) this.$refs.table.toggleRowSelection(row)
        },
        clearSelected() {
            if (this.$refs.table) this.$refs.table.clearSelection()
            this.selected = []
        },
        // labels in the PDF: one per line; an Oscar line's set is 2 item labels +
        // the supplier card (when the prefix is known)
        selectedLabelCount() {
            const s = this.labelSel
            if (!s) return 0
            return s.part.length + s.customer.length +
                s.oscar.reduce((t, l) => t + (this.oscarLabelArgs(l).record.faultyCodePrefix ? 3 : 2), 0)
        },
        // One PDF in the table's order, by kind as on a batch's "Print labels": the
        // part labels and Special Orders on the chosen size, then Oscar's sets
        // (100 × 50, or 60 × 40 barcode labels with their 100 × 50 supplier cards
        // moved to the very end), then other customers' Order Dispatch labels
        // (Best Sourcing 100 × 50 / 70 × 40).
        buildSelectedLabels() {
            const s = this.labelSel
            if (!s) return null
            const items = s.part.map(l => {
                const special = l.category === 'Special Order'
                return { line: special ? { orderNo: l.orderNo, name: l.productName || '' } : l, special }
            })
            let doc = items.length ? buildSppMixedLabelsPdf(items) : null
            const split = this.oscarLabelSize !== '100x50'
            for (const l of s.oscar) doc = appendOscarLabelsToDoc(doc, this.oscarLabelArgs(l), 1, split ? 'items' : 'all')
            for (const l of s.customer) doc = appendDispatchLabelsToDoc(doc, this.customerLabelArgs(l), 1)
            if (split) for (const l of s.oscar) doc = appendOscarLabelsToDoc(doc, this.oscarLabelArgs(l), 1, 'cards')
            return doc
        },
        async printSelectedLabels() {
            if (!this.selected.length || this.labelBusy) return
            this.labelBusy = true
            this.cleanupLabels()
            this.labelHasBs = false
            this.labelHasOscar = false
            try {
                // the latest copy of each ticked line, in the table's order;
                // lines ticked on another page / list follow in the order ticked
                const pos = new Map(this.rows.map((r, i) => [r._id, i]))
                const at = r => (pos.has(r._id) ? pos.get(r._id) : Infinity)
                const picked = this.selected
                    .map(s => this.rows.find(r => r._id === s._id) || s)
                    .map((r, i) => ({ r, i }))
                    .sort((a, b) => (at(a.r) - at(b.r)) || (a.i - b.i))
                    .map(x => x.r)
                const named = await withLabelNames(picked)
                const sel = { part: [], oscar: [], customer: [] }
                for (const l of named) {
                    if (l.category === 'Special Order') sel.part.push(l)
                    else if (l.forCustomer === 'OSCAR') sel.oscar.push(l)
                    else if (this.isCustomerLabel(l)) sel.customer.push(l)
                    else sel.part.push(l)
                }
                this.labelSel = sel
                const count = this.selectedLabelCount()
                if (count > MAX_LABELS) {
                    this.$message.warning(this.$tp('Too many labels ({n}) — tick fewer lines', { n: count }))
                    return
                }
                if (sel.oscar.some(l => !this.oscarLabelArgs(l).record.faultyCodePrefix)) {
                    this.$message.warning(this.$tp('No return-code prefix on the dispatch record — the supplier card is left out'))
                }
                this.labelMulti = true
                this.labelOscar = !sel.part.length // only fixed-size pages: no size / orientation choice
                this.labelHasBs = sel.customer.some(l => isBestSourcingCustomer(this.customerLabelArgs(l).record.customerName))
                this.labelHasOscar = sel.oscar.length > 0
                this.labelCount = count
                const doc = this.buildSelectedLabels()
                if (!doc) { this.$message.info(this.$tp('Nothing to print')); return }
                this.labelBuild = () => this.buildSelectedLabels()
                this.labelFileName = `labels_${picked.length}-lines_${new Date().toISOString().slice(0, 10)}.pdf`
                this.labelUrl = doc.output('bloburl') + '#toolbar=0'
                this.labelTitle = this.$tp('Labels') + ' — ' + this.$tp('{n} line(s) selected', { n: picked.length })
                this.labelVisible = true
            } catch (e) {
                this.$message.error(this.$tp('Could not build the labels'))
            } finally {
                this.labelBusy = false
            }
        },
        // Portrait / landscape and 60 × 40 / 50 × 40: remembered for next
        // time, preview redrawn.
        onLabelOrientation(v) {
            setLabelOrientation(v)
            this.redrawLabels()
        },
        onLabelSize(v) {
            setLabelSize(v)
            this.redrawLabels()
        },
        onBsLabelSize(v) {
            setBsLabelSize(v)
            this.redrawLabels()
        },
        onOscarLabelSize(v) {
            setOscarLabelSize(v)
            this.redrawLabels()
        },
        redrawLabels() {
            if (!this.labelBuild) return
            try {
                const doc = this.labelBuild()
                if (!doc) return
                this.cleanupLabels()
                this.labelUrl = doc.output('bloburl') + '#toolbar=0'
            } catch (e) {
                this.$message.error(this.$tp('Could not build the labels'))
            }
        },
        printLabels() {
            if (!this.labelBuild) return
            const doc = this.labelBuild()
            doc.autoPrint()
            const w = window.open(doc.output('bloburl'))
            if (!w) this.$message.warning(this.$tp('Pop-up blocked — use Download instead'))
        },
        downloadLabels() {
            if (this.labelBuild) this.labelBuild().save(this.labelFileName)
        },
        cleanupLabels() {
            if (this.labelUrl) { try { URL.revokeObjectURL(this.labelUrl.replace('#toolbar=0', '')) } catch (e) { /* ignore */ } }
            this.labelUrl = ''
        },
        // ── A New Product line → a Zoho item ───────────────────────
        // a New Product not in Zoho yet (not cancelled), for whoever may create items
        canZohoCreate(row) {
            return !!row && row.category === 'New Product' && !row.itemId && row.status !== 'cancelled' && this.can('spp:product:create')
        },
        openZohoCreate(row) {
            this.zohoOrder = row
            this.zohoVisible = true
        },
        onZohoCreated() {
            // the line now carries the item: the list, and the details if open
            this.load()
            if (this.detailVisible && this.detail && this.zohoOrder && this.detail._id === this.zohoOrder._id) this.openDetail(this.detail)
        },
        // ── Details ────────────────────────────────────────────────
        // ?open=<line id> (user ask 2026-12-02 — the Stock Monitoring item
        // drawer's Purchase Order lines): the list switches to where the line
        // lives (空运 / 海运 / a pinned channel), searches its SP number, and
        // its details open. The `open` param is then dropped from the address.
        async openFromRoute() {
            const id = String((this.$route.query && this.$route.query.open) || '')
            if (!id) return
            let order = null
            try { const r = await getOrder(id); order = r && r.order } catch (e) { /* not found: the list as asked */ }
            if (order) {
                // the search finds it anywhere; its list is where "Back to" goes
                this.codeSearch = this.codeQuery = order.orderNo
                this.openOnly = false
                this.activeStatus = ''
                this.activeSupplier = ''
                this.activeSeaCat = ''
                if (PINNED_CATS.includes(order.category)) {
                    this.activeCategory = order.category
                } else {
                    this.activeCategory = order.category === SEA ? SEA : ''
                    this.expandedRoot = order.category === SEA ? 'sea' : 'root'
                }
                this.markTree()
            }
            const { open, ...rest } = this.$route.query
            this.$router.replace({ query: { ...rest, ...(order ? { search: order.orderNo } : {}) } }).catch(() => {})
            this.reload()
            this.$nextTick(this.fitTable)
            if (order) this.openDetail(order)
        },
        async openDetail(row) {
            this.detail = row
            this.detailForm = { note: row.note || '', orderQty: row.orderQty, category: row.category || '', requestedFor: row.requestedFor || '', urgent: !!row.urgent, productName: row.productName || '', needsQuote: row.needsQuote !== false }
            this.detailVisible = true
            this.detailLoading = true
            try {
                const r = await getOrder(row._id)
                if (r && r.order) {
                    this.detail = r.order
                    this.detailForm = { note: r.order.note || '', orderQty: r.order.orderQty, category: r.order.category || '', requestedFor: r.order.requestedFor || '', urgent: !!r.order.urgent, productName: r.order.productName || '', needsQuote: r.order.needsQuote !== false }
                }
            } catch (e) { /* the row's copy stands */ } finally {
                this.detailLoading = false
            }
        },
        async saveDetail() {
            this.detailSaving = true
            try {
                const data = { note: this.detailForm.note }
                if (this.editable) { data.orderQty = this.detailForm.orderQty; data.category = this.detailForm.category }
                if (this.urgentEditable) data.urgent = !!this.detailForm.urgent
                if (this.isSpecialDetail) {
                    data.requestedFor = this.detailForm.requestedFor || ''
                    if (this.nameEditable) {
                        const name = (this.detailForm.productName || '').trim()
                        if (!name) { this.$message.warning(this.$tp('Enter the product name')); return }
                        data.productName = name
                    }
                    if (this.quoteEditable) data.needsQuote = !!this.detailForm.needsQuote
                }
                const r = await updateOrder(this.detail._id, data)
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.$message.success(this.$tp('Saved'))
                this.detailVisible = false
                this.load()
            } catch (e) {
                this.$message.error(this.msg(e, this.$tp('Failed to save')))
            } finally {
                this.detailSaving = false
            }
        },
        // Photos save at once; the list catches up when the details close.
        async addPhoto({ file }) {
            const d = this.detail
            if (!d) return
            this.photoBusy = true
            try {
                const fd = new FormData()
                fd.append('image', file, file.name)
                const r = await uploadOrderImage(d._id, fd)
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.$set(d, 'images', [...(d.images || []), r.image])
                this.photosChanged = true
                this.$message.success(this.$tp('Photo added'))
            } catch (e) {
                this.$message.error(this.msg(e, this.$tp('Failed to upload the photo')))
            } finally {
                this.photoBusy = false
            }
        },
        async removePhoto(im) {
            try {
                await this.$confirm(this.$tp('Remove this photo?'), this.$tp('Photos'),
                    { type: 'warning', customClass: 'spp-msgbox', confirmButtonText: this.$tp('Remove'), cancelButtonText: this.$tp('Keep') })
            } catch (e) { return }
            const d = this.detail
            try {
                const r = await deleteOrderImage(d._id, im.id)
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.$set(d, 'images', (d.images || []).filter(i => i.id !== im.id))
                this.photosChanged = true
            } catch (e) {
                this.$message.error(this.msg(e, this.$tp('Failed to update the order')))
            }
        },
        onDetailClosed() {
            if (this.photosChanged) { this.photosChanged = false; this.load() }
        }
    }
}
</script>

<style lang="scss" scoped>
.spp-page { display: flex; height: calc(100vh - 84px); overflow: hidden; }
.spp-main { flex: 1; min-width: 0; display: flex; flex-direction: column; padding: 12px 16px 8px; background: #fff; }
.spp-node { display: flex; align-items: center; min-width: 0; width: 100%; }
.spp-node-icon { color: #909399; margin-right: 6px; flex-shrink: 0; }
.spp-node-label { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.spp-node-count { flex-shrink: 0; margin-left: 8px; font-size: 11px; font-weight: 600; color: #f56c6c; font-variant-numeric: tabular-nums; }
.spp-node-count.is-zero { color: #c0c4cc; font-weight: 400; }
.spp-topbar { display: flex; flex-wrap: wrap; justify-content: flex-end; align-items: center; gap: 8px; margin-bottom: 10px; }
.spp-header { margin-bottom: 8px; }
.spp-h-title { font-size: 18px; font-weight: 600; color: #303133; }
.spp-h-sub { font-size: 12px; color: #909399; margin-top: 2px; }
.spp-h-back { padding: 0; font-size: 12px; }
.spp-filters { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 12px; margin-bottom: 10px; }
.spp-f-item { display: flex; flex-direction: column; gap: 3px; }
.spp-f-item label { font-size: 12px; color: #909399; }
.spp-f-grow { flex: 1; min-width: 160px; }
.spp-f-code { width: 240px; }
.spp-kpis { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 10px; margin-bottom: 10px; }
.spp-kpi { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border: 1px solid #ebeef5; border-radius: 6px; cursor: pointer; transition: box-shadow .15s;
    &:hover { box-shadow: 0 2px 8px rgba(0,0,0,.06); }
    &.active { border-color: #409eff; box-shadow: 0 0 0 1px #409eff inset; }
}
.spp-kpi-icon { width: 34px; height: 34px; border-radius: 8px; display: flex; align-items: center; justify-content: center; font-size: 17px; flex-shrink: 0; }
.spp-kpi-label { font-size: 12px; color: #909399; }
.spp-kpi-count { font-size: 18px; font-weight: 600; color: #303133; line-height: 1.1; }
/* Smaller screens: the header rows shrink and the status cards become one
   row of chips (the columns are handled by `compact` in the script). */
@media (max-width: 1440px) {
    .spp-main { padding: 8px 10px 6px; }
    .spp-topbar { margin-bottom: 6px; }
    .spp-header { margin-bottom: 2px; }
    .spp-h-title { font-size: 16px; }
    .spp-filters { gap: 8px; margin-bottom: 8px; }
    .spp-kpis { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; }
    .spp-kpi { gap: 6px; padding: 3px 10px 3px 4px; border-radius: 16px; }
    .spp-kpi-icon { width: 22px; height: 22px; border-radius: 50%; font-size: 12px; }
    .spp-kpi-body { display: flex; align-items: baseline; gap: 5px; }
    .spp-kpi-label { font-size: 12px; white-space: nowrap; }
    .spp-kpi-count { font-size: 13px; }
}
.spp-fold { color: #909399; }
.spp-table { flex: 1; }
.spp-no { font-weight: 600; color: #303133; font-variant-numeric: tabular-nums; }
.spp-sub { font-size: 11px; color: #909399; }
.spp-cat { margin-left: 8px; padding: 0 5px; border-radius: 3px; background: #f4f4f5; color: #606266; }
.spp-note { font-size: 11px; color: #e6a23c; }
.spp-warn { color: #f56c6c; }
.spp-qty-full { color: #67c23a; }
.spp-qty-short { color: #e6a23c; }
.spp-prod-name { color: #303133; line-height: 1.35; }
.spp-prod-zoho { margin-left: 4px; color: #c0c4cc; &:hover { color: #409eff; } }
.spp-link { color: #409eff; text-decoration: none; margin-right: 6px; &:hover { text-decoration: underline; } }
.spp-quote-tag { font-size: 10px; color: #e6a23c; border: 1px solid #f5dab1; border-radius: 3px; padding: 0 3px; }
.spp-status { display: inline-block; padding: 2px 8px; border-radius: 10px; font-size: 11px; white-space: nowrap; }
.spp-more { margin-left: 4px; color: #909399; }
.spp-act-label { margin-left: 4px; }
/* inline unit price (ordered lines) */
.spp-pview { display: inline-flex; align-items: center; gap: 4px; cursor: pointer; padding: 2px 4px; border-radius: 4px; &:hover { background: #f5f7fa; .spp-pencil { opacity: 1; } } }
.spp-pencil { font-size: 11px; color: #409eff; opacity: 0; transition: opacity .15s; }
.spp-pedit { display: inline-flex; align-items: center; gap: 2px; }
.spp-pinput { width: 66px; ::v-deep .el-input__inner { padding: 0 6px; text-align: right; } }
.spp-psave { color: #67c23a; padding: 2px; }
.spp-pcancel { color: #909399; padding: 2px; }
.label-orient { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; font-size: 12px; color: #909399; flex-wrap: wrap; }
.label-orient-gap { margin-left: 12px; }
.spp-label-frame { width: 100%; height: 56vh; border: 1px solid #ebeef5; background: #fff; }
.spp-confirm { color: #0ea5a5; }
/* the pinned lists above the tree — Stock Monitoring's .dash-tab look */
.spp-pin { margin: 10px 10px 0; padding: 0 10px; height: 34px; display: flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 600;
    color: #606266; border: 1px solid #e8eaed; border-radius: 4px; cursor: pointer; transition: all .15s;
    i { color: #909399; font-size: 15px; }
    &:hover { color: #409eff; border-color: #b3d8ff; background: #f0f7ff; i { color: #409eff; } }
    &.on { color: #409eff; background: #e6f0fd; border-color: #b3d8ff; i { color: #409eff; } }
    &:last-of-type { margin-bottom: 4px; } }
.spp-pin-label { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* Order New Product */
.spp-np-steps { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; padding: 8px 10px; margin-bottom: 14px;
    background: #f7f9fc; border: 1px solid #ebeef5; border-radius: 6px; font-size: 12px; color: #909399;
    > i { color: #c0c4cc; font-size: 11px; } }
.spp-np-step { display: inline-flex; align-items: center; gap: 5px; white-space: nowrap;
    b { display: inline-flex; align-items: center; justify-content: center; width: 18px; height: 18px; border-radius: 50%;
        background: #e4e7ed; color: #606266; font-size: 11px; }
    &.is-now { color: #409eff; font-weight: 600; b { background: #409eff; color: #fff; } } }
.spp-np-qty { flex: 0 0 auto; }
.spp-np-form .el-form-item { margin-bottom: 12px; }
.spp-np-added { margin-top: 4px; padding: 8px 10px; border: 1px dashed #c2e7b0; border-radius: 6px; background: #f0f9eb; max-height: 140px; overflow-y: auto; }
.spp-np-added-title { font-size: 12px; color: #67c23a; font-weight: 600; margin-bottom: 4px; }
.spp-np-added-row { display: flex; gap: 8px; align-items: baseline; font-size: 12px; color: #303133; padding: 2px 0;
    b { flex-shrink: 0; color: #606266; } }
.spp-np-added-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* Special Order: who it is for / urgent; photos */
.spp-name-edit { width: calc(100% - 36px); max-width: 480px; margin-right: 6px; }
.spp-for { margin-left: 6px; color: #409eff; background: #ecf5ff; border-radius: 10px; padding: 0 6px; white-space: nowrap; }
.spp-urgent { margin-left: 6px; color: #fff; background: #f56c6c; border-radius: 10px; padding: 0 6px; font-weight: 600; white-space: nowrap; }
/* an open urgent line (first in the list): red tint + a bar on the left */
.spp-table ::v-deep .spp-sel-col .cell { padding: 0; text-overflow: clip; }
.spp-table ::v-deep .el-table__body tr { cursor: pointer; }
.spp-table ::v-deep .spp-row-urgent > td { background: #fef0f0; }
.spp-table ::v-deep .spp-row-urgent:hover > td { background: #fde2e2 !important; }
.spp-table ::v-deep .spp-row-urgent > td:first-child { box-shadow: inset 3px 0 0 #f56c6c; }
.spp-dd-urgent { color: #f56c6c; }
.spp-photos { margin-left: 6px; color: #909399; cursor: pointer; white-space: nowrap; &:hover { color: #409eff; } }
.spp-view { margin-right: auto; flex-shrink: 0; display: inline-flex; white-space: nowrap; }
.spp-np-types { display: flex; gap: 10px; margin-bottom: 12px; }
.spp-np-type { flex: 1; display: flex; align-items: center; gap: 10px; padding: 10px 12px; border: 1px solid #dcdfe6; border-radius: 8px; cursor: pointer; transition: all .15s; position: relative;
    &:hover { border-color: #b3d8ff; background: #f7fbff; }
    &.on { border-color: #409eff; background: #ecf5ff; box-shadow: 0 0 0 1px #409eff inset; .spp-np-type-icon { color: #409eff; } } }
.spp-np-type-icon { font-size: 22px; color: #909399; }
.spp-np-type-text { flex: 1; min-width: 0; }
.spp-np-type-title { font-size: 13px; font-weight: 600; color: #303133; }
.spp-np-type-sub { font-size: 11px; color: #909399; margin-top: 2px; }
.spp-np-type-tick { color: #409eff; font-size: 16px; }
.spp-np-urgent { flex: 0 0 auto; ::v-deep .el-form-item__label { visibility: hidden; } }
.spp-np-opt { font-size: 11px; color: #c0c4cc; font-weight: 400; }
.spp-np-photo-item { margin-bottom: 4px !important; }
.spp-np-photos { line-height: 1;
    ::v-deep .el-upload--picture-card { width: 72px; height: 72px; line-height: 78px; border-radius: 6px; i { font-size: 20px; } }
    ::v-deep .el-upload-list--picture-card .el-upload-list__item { width: 72px; height: 72px; margin: 0 8px 8px 0; border-radius: 6px; }
    ::v-deep .el-upload-list--picture-card .el-upload-list__item-actions { font-size: 14px; }
    ::v-deep .el-upload-list__item.is-ready .el-upload-list__item-status-label { display: none; }
    &.full ::v-deep .el-upload--picture-card { display: none; } }
.spp-np-added-icon { color: #909399; flex-shrink: 0; }
.spp-photo-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.spp-photo { position: relative; width: 72px; height: 72px; }
.spp-photo-img { width: 72px; height: 72px; border-radius: 6px; border: 1px solid #ebeef5; }
.spp-photo-del { position: absolute; top: -6px; right: -6px; width: 18px; height: 18px; line-height: 18px; text-align: center; font-size: 11px;
    border-radius: 50%; background: #f56c6c; color: #fff; cursor: pointer; box-shadow: 0 1px 3px rgba(0, 0, 0, .2); }
.spp-photo-add-box { width: 72px; height: 72px; border: 1px dashed #c0ccda; border-radius: 6px; display: flex; align-items: center; justify-content: center;
    color: #8c939d; font-size: 20px; background: #fbfdff; &:hover { border-color: #409eff; color: #409eff; } }
.spp-tag-for { display: inline-block; vertical-align: middle; margin-left: 4px; color: #fff; background: #409eff; border-radius: 8px; padding: 0 5px; font-size: 10px; line-height: 15px; height: 15px; font-weight: 600; letter-spacing: .2px; white-space: nowrap; }
.spp-tag-quote { display: inline-flex; align-items: center; gap: 2px; color: #e6a23c; background: #fdf6ec; border-radius: 10px; padding: 0 6px; font-size: 11px; white-space: nowrap; }
.spp-act-quote { color: #e6a23c; }
.spp-tag-ok { display: inline-flex; align-items: center; gap: 2px; color: #67c23a; background: #f0f9eb; border-radius: 10px; padding: 0 6px; font-size: 11px; white-space: nowrap; }
.spp-act-confirm { color: #0ea5a5; font-weight: 600; }
.spp-empty { color: #909399; }
.spp-pager { padding-top: 8px; text-align: right; }
/* ── phone (< 768px): list strip, cards, folded filters ── */
.spp-mlists { display: flex; gap: 6px; overflow-x: auto; padding-bottom: 8px; margin-bottom: 2px; scrollbar-width: none; -webkit-overflow-scrolling: touch;
    &::-webkit-scrollbar { display: none; } }
.spp-mchip { flex-shrink: 0; display: inline-flex; align-items: center; gap: 5px; height: 30px; padding: 0 11px; border: 1px solid #e4e7ed; border-radius: 15px;
    font-size: 12px; color: #606266; background: #fff; white-space: nowrap; cursor: pointer;
    i { color: #909399; }
    b { color: #f56c6c; font-weight: 600; font-size: 11px; }
    &.is-pin { font-weight: 600; }
    &.on { color: #409eff; border-color: #409eff; background: #ecf5ff; i { color: #409eff; } } }
.spp-mchip-sep { flex: 0 0 1px; background: #e4e7ed; margin: 5px 2px; }
/* 空运 / 海运 themselves (their tabs follow) */
.spp-mchip.is-root { font-weight: 600; }
.spp-mcards { flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 10px; padding: 2px 0 10px; -webkit-overflow-scrolling: touch; }
.spp-mempty { display: block; text-align: center; padding: 40px 0; }
.spp-f-toggle { flex-shrink: 0; }
@media (max-width: 767px) {
    .spp-main { padding: 8px 10px 4px; }
    .spp-topbar { flex-wrap: nowrap; gap: 6px; .el-button + .el-button { margin-left: 0; } }
    .spp-filters { gap: 8px; margin-bottom: 8px; align-items: center;
        .spp-f-item label { display: none; }
        .spp-f-code { order: -3; flex: 1 1 100%; width: auto; }
        .spp-f-grow { order: -2; flex: 1 1 0; min-width: 0; }
        .spp-f-toggle { order: -1; margin-left: 0; }
        .spp-f-item:not(.spp-f-grow):not(.spp-f-code) { flex: 1 1 0; min-width: 0; } }
    .spp-kpis { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; &::-webkit-scrollbar { display: none; } }
    .spp-kpi { flex-shrink: 0; }
    .spp-pager { padding-top: 6px; text-align: center; }
}
.spp-dlg-head { font-size: 15px; font-weight: 600; color: #303133; i { color: #409eff; margin-right: 4px; } }
.spp-dlg-no { margin-left: 8px; font-weight: 400; color: #909399; font-size: 13px; }
.spp-line-name { color: #303133; line-height: 1.3; }
.spp-card { padding: 10px 12px; border: 1px solid #ebeef5; border-radius: 6px; background: #fafafa; margin-bottom: 12px; }
.spp-row { display: flex; gap: 12px; }
.spp-col { flex: 1; }
.spp-hint { font-size: 12px; color: #909399; i { margin-right: 3px; } }
.spp-detail-note { margin-top: 12px; }
.spp-zoho-create { color: #409eff; cursor: pointer; white-space: nowrap; &:hover { text-decoration: underline; } i { margin-right: 1px; } }
.spp-zoho-btn { margin-left: 8px; padding: 4px 8px; }
.spp-detail-label { font-size: 12px; color: #909399; margin-bottom: 4px; }
.spp-history { margin-top: 12px; }
.spp-hist-split { color: #C2410C; font-weight: 500; }
.spp-hist-row { display: flex; gap: 8px; font-size: 12px; padding: 3px 0; border-bottom: 1px dashed #f0f0f0; }
.spp-hist-when { color: #909399; font-variant-numeric: tabular-nums; white-space: nowrap; }
.spp-hist-action { color: #303133; }
</style>

<style lang="scss">
.spp-suggestions { min-width: 460px !important; li { line-height: 1.3 !important; padding: 4px 12px !important; } }
/* Element's dialog body breaks words mid-letter; wrap at spaces instead */
.spp-np-dlg .el-dialog__body, .spp-dlg-m .el-dialog__body { word-break: normal; overflow-wrap: break-word; }
/* phone: message boxes and dialogs fit the screen */
.spp-msgbox { max-width: calc(100vw - 24px); }
.spp-dlg-m { margin-bottom: 3vh !important;
    .el-dialog__header { padding: 14px 14px 8px; }
    .el-dialog__body { padding: 10px 14px; }
    .el-dialog__footer { padding: 8px 14px 14px; }
    .spp-dlg-foot { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; .el-button { flex: 1 1 auto; } .el-button + .el-button { margin-left: 0; } }
    .spp-row { gap: 8px; }
    .spp-hist-row { flex-wrap: wrap; gap: 2px 8px; }
    .el-descriptions-item__label { white-space: nowrap; width: 84px; }
    .spp-np-types { gap: 8px; }
    .spp-np-type { padding: 8px 10px; gap: 8px; }
    .spp-np-type-sub, .spp-np-type-tick { display: none; }
    .spp-np-type-icon { font-size: 18px; }
    .spp-label-frame { height: 48vh; } }
</style>
