<template>
    <!-- embedded: the work screen alone, for one sales order — shown in the
         order window's Dispatch tab (2026-12-31) -->
    <div :class="embedded ? 'inflow-dispatch od-embedded' : 'inflow-dispatch app-container'">
        <template v-if="!embedded">
        <div class="od-filters">
            <el-input v-model="query.search" size="small" clearable class="f-search"
                placeholder="Search number / custom number / customer / SKU…" prefix-icon="el-icon-search"
                @keyup.enter.native="reload" @clear="reload" />
            <el-select v-model="query.customer" size="small" clearable filterable
                placeholder="Customer" class="f-customer" @change="reload">
                <el-option v-for="c in customerOptions" :key="c" :label="c" :value="c" />
            </el-select>
            <!-- Defaults to everything still open — dispatched and closed
                 records are finished paperwork and only show when ticked.
                 Empty = all. -->
            <el-select v-model="query.status" size="small" class="f-status" multiple collapse-tags
                placeholder="All statuses" @change="reload">
                <el-option label="Pending" value="pending" />
                <el-option label="Partial" value="partial" />
                <el-option label="Dispatched" value="dispatched" />
                <el-option label="Closed" value="closed" />
            </el-select>
            <span class="od-spacer" />
            <span class="od-meta">{{ total.toLocaleString() }} orders</span>
            <!-- A dispatch record comes from its sales order (2026-12-30):
                 New Order makes both. -->
            <el-button v-hasPermi="['inflow:order:create']" size="small" icon="el-icon-plus"
                title="A dispatch record is made from its sales order — this opens New Order"
                @click="newOrder">New Order</el-button>
            <el-button size="small" icon="el-icon-refresh" @click="load">Refresh</el-button>
            <el-button size="small" type="primary" icon="el-icon-search" @click="reload">Search</el-button>
        </div>

        <el-table v-loading="loading" :data="rows" border size="mini" row-key="_id" height="calc(100vh - 210px)">
            <el-table-column prop="invoiceNumber" label="Order Dispatch" min-width="180">
                <template slot-scope="s">
                    <div class="od-inv">
                        <!-- Opens this record's dispatch dialog. -->
                        <el-link type="primary" :underline="false" class="od-inv-link"
                            @click="openDispatch(s.row)">{{ s.row.invoiceNumber }}</el-link>
                    </div>
                    <div v-if="s.row.vendor" class="od-vendor" :title="s.row.vendor">{{ s.row.vendor }}</div>
                </template>
            </el-table-column>
            <el-table-column prop="customerName" label="Customer" min-width="170" show-overflow-tooltip>
                <template slot-scope="s">
                    <div v-if="s.row.customerName">{{ s.row.customerName }}</div>
                    <!-- The linked sales order — jumps to Sales Orders with
                         that order's detail dialog opened. -->
                    <el-link v-if="s.row.linkedInvoiceNumber && orderIdOf(s.row)" type="primary" :underline="false"
                        class="od-linked" @click="goOrderDetail(s.row)">
                        <i class="el-icon-connection" /> {{ s.row.linkedInvoiceNumber }}<span
                            v-if="s.row.linkedCustomNumber" class="od-cust-no" title="The order's custom number"> · {{ s.row.linkedCustomNumber }}</span>
                    </el-link>
                    <div v-else-if="s.row.linkedInvoiceNumber" class="od-linked">
                        <i class="el-icon-connection" /> {{ s.row.linkedInvoiceNumber }}<span
                            v-if="s.row.linkedCustomNumber" class="od-cust-no" title="The order's custom number"> · {{ s.row.linkedCustomNumber }}</span>
                    </div>
                    <span v-if="!s.row.customerName && !s.row.linkedInvoiceNumber" class="od-dim">
                        {{ s.row.createdBy ? `Uploaded by ${s.row.createdBy}` : 'Manual upload' }}
                    </span>
                </template>
            </el-table-column>
            <el-table-column label="Date" width="110">
                <template slot-scope="s">{{ dateStr(s.row) }}</template>
            </el-table-column>
            <el-table-column label="Items" width="80" align="right">
                <template slot-scope="s">{{ liveCount(s.row) }}</template>
            </el-table-column>
            <el-table-column label="Dispatched" width="130" align="center">
                <template slot-scope="s">
                    <span :class="{ 'od-done': s.row.dispatchStatus === 'dispatched' }">
                        {{ s.row.dispatchedQty }} / {{ s.row.orderedQty }} units
                    </span>
                </template>
            </el-table-column>
            <el-table-column label="Batches" width="90" align="center">
                <template slot-scope="s">{{ (s.row.dispatchBatches || []).length || '—' }}</template>
            </el-table-column>
            <el-table-column label="Status" width="105" align="center">
                <template slot-scope="s">
                    <el-tooltip v-if="s.row.dispatchStatus === 'closed'" :content="closedText(s.row)" placement="top">
                        <el-tag size="mini" :type="dispatchTag(s.row.dispatchStatus)">{{ dispatchLabel(s.row.dispatchStatus) }}</el-tag>
                    </el-tooltip>
                    <el-tag v-else size="mini" :type="dispatchTag(s.row.dispatchStatus)">{{ dispatchLabel(s.row.dispatchStatus) }}</el-tag>
                </template>
            </el-table-column>
            <el-table-column label="" width="330" align="center">
                <template slot-scope="s">
                    <el-button size="mini" type="text" icon="el-icon-box" @click="openDispatch(s.row)">Dispatch</el-button>
                    <template v-if="s.row.recordType === 'manual'">
                        <!-- Close = leave the undispatched rest as it is. -->
                        <el-button v-if="s.row.dispatchStatus === 'pending' || s.row.dispatchStatus === 'partial'"
                            size="mini" type="text" icon="el-icon-circle-close" class="od-close-btn"
                            @click="closeDispatch(s.row)">Close</el-button>
                        <el-button v-else-if="s.row.dispatchStatus === 'closed'" size="mini" type="text"
                            icon="el-icon-refresh-left" @click="reopenDispatch(s.row)">Reopen</el-button>
                        <!-- Made from its order: it stays with it. A record made
                             before 2026-12-30 can still be linked, or get an
                             order made from it. -->
                        <el-button v-if="!s.row.fromOrder" size="mini" type="text" icon="el-icon-connection" @click="openLink(s.row)">Link</el-button>
                        <el-button v-if="!s.row.linkedOrderId" v-hasPermi="['inflow:order:create']" size="mini" type="text"
                            icon="el-icon-document-add" title="Make a sales order from this record"
                            @click="openOrderFrom(s.row)">Create Order</el-button>
                        <el-button size="mini" type="text" icon="el-icon-delete" class="od-del" @click="deleteUpload(s.row)" />
                    </template>
                </template>
            </el-table-column>
        </el-table>

        <div class="od-pager">
            <el-pagination background layout="total, sizes, prev, pager, next, jumper"
                :total="total" :page-size="query.pageSize" :page-sizes="[25, 50, 100, 200]"
                :current-page="query.page" @current-change="onPage" @size-change="onSize" />
        </div>

        </template>
        <div v-if="embedded && embedLoading && !dispatchRecord" v-loading="true" class="od-embed-loading" />

        <!-- Dispatch dialog — line items, scan-to-batch, batch history -->
        <dispatch-shell :inline="embedded" :visible.sync="dispatchVisible" width="1080px" top="4vh" @close="resetDispatch">
            <div v-if="dispatchRecord" slot="title" class="od-dlg-title">
                <template v-if="!titleEdit.on">
                    Dispatch — {{ dispatchRecord.invoiceNumber }}
                    <el-button type="text" size="mini" icon="el-icon-edit" class="od-title-edit-btn"
                        title="Rename this record" @click="startTitleEdit" />
                    <el-tag size="mini" :type="dispatchTag(dispatchRecord.dispatchStatus)">{{ dispatchLabel(dispatchRecord.dispatchStatus) }}</el-tag>
                    <span class="od-dlg-progress">{{ dispatchRecord.dispatchedQty }} / {{ dispatchRecord.orderedQty }} units dispatched</span>
                </template>
                <template v-else>
                    Dispatch —
                    <el-input v-model="titleEdit.value" size="mini" class="od-title-input"
                        placeholder="Record title" @keyup.enter.native="saveTitleEdit" />
                    <el-button type="text" size="mini" icon="el-icon-check" class="od-title-save"
                        :loading="titleEdit.saving" @click="saveTitleEdit" />
                    <el-button type="text" size="mini" icon="el-icon-close" class="od-title-cancel"
                        :disabled="titleEdit.saving" @click="titleEdit.on = false" />
                </template>
            </div>
            <div v-if="dispatchRecord" class="od-dlg-body">
                <el-tabs v-model="dispatchTab" @tab-click="onDispatchTab">
                    <el-tab-pane name="dispatch">
                        <span slot="label"><i class="el-icon-box" /> Dispatch</span>
                <!-- Closed: the rest stays undispatched; no scanning until
                     it is reopened. -->
                <el-alert v-if="dispatchClosed" type="info" :closable="false" show-icon class="od-closed-alert"
                    :title="`Closed with ${totalRemaining} unit${totalRemaining === 1 ? '' : 's'} not dispatched`">
                    <div class="od-closed-body">
                        <span>{{ closedText(dispatchRecord) }}</span>
                        <el-button size="mini" icon="el-icon-refresh-left" @click="reopenDispatch(dispatchRecord)">Reopen</el-button>
                    </div>
                </el-alert>
                <!-- Scan-to-batch bar -->
                <div v-else class="od-scan-row">
                    <el-input
                        ref="scanInput"
                        v-model="scanCode"
                        size="small"
                        class="od-scan-input"
                        placeholder="Scan or type an iMobile SKU / barcode, then Enter — each scan adds 1 to the batch"
                        prefix-icon="el-icon-full-screen"
                        clearable
                        @keyup.enter.native="handleScan"
                    />
                    <el-button size="small" @click="handleScan">Add</el-button>
                    <span class="od-spacer" />
                    <span v-if="batchUnits" class="od-batch-units">This batch: <b>{{ batchUnits }}</b> unit{{ batchUnits === 1 ? '' : 's' }}</span>
                    <el-button
                        size="small"
                        icon="el-icon-magic-stick"
                        :loading="batchSaving"
                        :disabled="!totalRemaining"
                        @click="autoFulfill"
                    >Fulfill Order</el-button>
                    <el-button
                        type="primary"
                        size="small"
                        icon="el-icon-finished"
                        :loading="batchSaving"
                        :disabled="!batchUnits"
                        @click="recordBatch"
                    >Record Batch + Packing List</el-button>
                </div>

                <!-- Remaining / fulfilled filter -->
                <div class="od-line-filter">
                    <el-radio-group v-model="lineFilter" size="mini">
                        <el-radio-button label="all">All ({{ liveCount(dispatchRecord) }})</el-radio-button>
                        <el-radio-button label="remaining">Remaining ({{ remainingCount }})</el-radio-button>
                        <el-radio-button label="fulfilled">Fulfilled ({{ fulfilledCount }})</el-radio-button>
                    </el-radio-group>
                    <span class="od-spacer" />
                    <el-button v-if="!dispatchClosed && dispatchRecord.recordType === 'manual'" size="mini"
                        icon="el-icon-circle-close" :disabled="!totalRemaining"
                        @click="closeDispatch(dispatchRecord)">Close Dispatch</el-button>
                    <el-button size="mini" icon="el-icon-printer" :disabled="!remainingCount"
                        @click="openRemainingList">Print Remaining</el-button>
                    <!-- Spare Parts Purchase lines for what is still owed (2026-10-14) -->
                    <el-button v-if="canRaisePo" size="mini" type="primary" plain icon="el-icon-shopping-cart-2" :disabled="!remainingCount" :loading="poSaving"
                        @click="createPoForRemaining">Create PO for Remaining</el-button>
                </div>

                <!-- Line items with live batch column (display order: scanned
                     line on top, completed lines at the bottom on open) -->
                <el-table ref="linesTable" :data="displayLines" size="mini" border max-height="380" :row-class-name="lineRowClass">
                    <el-table-column label="iMobile SKU" min-width="150">
                        <template slot-scope="li">
                            <!--
                                Same inline editor as the SKU Mapping page:
                                search a Zoho product and pick it to map the
                                barcode (saves to the global SKU Mapping list,
                                so every other order learns it too), or type a
                                raw SKU and confirm with Enter / ✓. Manual-
                                upload lines carry their SKU from the uploaded
                                file and aren't map-driven.
                            -->
                            <div v-if="canMapLine(li.row)" class="od-sku-cell">
                                <el-autocomplete
                                    :value="skuDraft(li.row)"
                                    size="mini"
                                    value-key="sku"
                                    :fetch-suggestions="fetchSkuSuggestions"
                                    :debounce="400"
                                    :trigger-on-focus="false"
                                    popper-class="od-sku-suggestions"
                                    :placeholder="li.row.imbSku ? '' : 'Search product / SKU…'"
                                    :class="{ 'od-sku-pending': !skuDraft(li.row) }"
                                    :disabled="savingLineIdx === li.row.__idx"
                                    @input="v => setSkuDraft(li.row.__idx, v)"
                                    @select="item => onLineSkuPicked(li.row, item)"
                                    @keyup.enter.native="saveLineSku(li.row.__idx)"
                                >
                                    <template slot-scope="{ item }">
                                        <div class="sku-suggestion" :title="item.name">
                                            <img v-if="item.imgUrl" :src="item.imgUrl" class="sku-suggestion-img" @error="onSuggestionImgError($event)" />
                                            <div v-else class="sku-suggestion-img sku-suggestion-img-placeholder"><i class="el-icon-picture-outline" /></div>
                                            <div class="sku-suggestion-info">
                                                <div class="sku-suggestion-name">{{ item.name }}</div>
                                                <div class="sku-suggestion-sku">{{ item.sku || 'no SKU' }}</div>
                                            </div>
                                        </div>
                                    </template>
                                </el-autocomplete>
                                <el-button
                                    v-if="lineSkuDirty(li.row)"
                                    size="mini"
                                    type="text"
                                    icon="el-icon-check"
                                    class="od-sku-save"
                                    :loading="savingLineIdx === li.row.__idx"
                                    @click="saveLineSku(li.row.__idx)"
                                />
                            </div>
                            <template v-else>
                                <b v-if="li.row.imbSku">{{ li.row.imbSku }}</b>
                                <span v-else class="od-dim">— not mapped</span>
                            </template>
                        </template>
                    </el-table-column>
                    <el-table-column label="Barcode" min-width="100" show-overflow-tooltip>
                        <template slot-scope="li">{{ li.row.sku || '—' }}</template>
                    </el-table-column>
                    <el-table-column label="Description" min-width="285" show-overflow-tooltip>
                        <template slot-scope="li">{{ li.row.description || '—' }}</template>
                    </el-table-column>
                    <el-table-column label="Ordered" width="76" align="right">
                        <template slot-scope="li">{{ li.row.quantity }}</template>
                    </el-table-column>
                    <el-table-column label="Dispatched" width="100" align="right">
                        <template slot-scope="li">
                            <span :class="{ 'od-done': lineDone(li.row) }">{{ Number(li.row.dispatchedQty) || 0 }}</span>
                        </template>
                    </el-table-column>
                    <el-table-column label="Remaining" width="150" align="right">
                        <template slot-scope="li">
                            <span :class="{ 'od-dim': remainingOf(li.row) === 0 }">{{ remainingOf(li.row) }}</span>
                            <!-- the purchase order lines raised for this line: number · status · qty (2026-10-14) -->
                            <div v-for="p in poFor(li.row)" :key="p.orderNo" :class="['od-po', 'od-po-' + p.status]"
                                :title="poTitle(p)" @click.stop="openPo(p)">
                                <i class="el-icon-shopping-cart-2" /> {{ poStatusLabel(p.status) }} · {{ poQty(p) }}
                            </div>
                        </template>
                    </el-table-column>
                    <el-table-column label="This Batch" width="130" align="center">
                        <template slot-scope="li">
                            <el-input-number
                                v-if="batchQty[li.row.__idx]"
                                :value="batchQty[li.row.__idx]"
                                :min="0" :max="remainingOf(li.row)"
                                size="mini" class="od-batch-qty"
                                @change="v => setBatchQty(li.row.__idx, v)" />
                            <el-button
                                v-else-if="remainingOf(li.row) > 0 && !dispatchClosed"
                                size="mini" type="text" icon="el-icon-plus"
                                @click="setBatchQty(li.row.__idx, 1)"
                            >Add</el-button>
                            <span v-else class="od-dim">—</span>
                        </template>
                    </el-table-column>
                    <el-table-column label="Label" width="64" align="center">
                        <template slot-scope="li">
                            <el-button size="mini" type="text" icon="el-icon-printer"
                                :disabled="!String(li.row.sku || '').trim()"
                                :title="String(li.row.sku || '').trim()
                                    ? (isOscarName(dispatchRecord.customerName) ? 'Print item ×2 + supplier card' : 'Print label')
                                    : 'No barcode on this line'"
                                @click="printDispatchLineLabel(li.row)" />
                        </template>
                    </el-table-column>
                    <!-- a Spare Parts Purchase line for this line's remaining units (2026-10-14) -->
                    <el-table-column v-if="canRaisePo" label="PO" width="56" align="center">
                        <template slot-scope="li">
                            <el-button size="mini" type="text" icon="el-icon-shopping-cart-2"
                                :disabled="remainingOf(li.row) <= 0 || !String(li.row.imbSku || '').trim()"
                                :title="!String(li.row.imbSku || '').trim() ? 'Map the iMobile SKU first' : remainingOf(li.row) > 0 ? 'Create a purchase order line for the remaining units' : 'Nothing remaining'"
                                @click="createPoLine(li.row)" />
                        </template>
                    </el-table-column>
                </el-table>
                    </el-tab-pane>

                    <el-tab-pane name="batches">
                        <span slot="label">
                            <i class="el-icon-printer" /> Recorded Batches
                            <span v-if="(dispatchRecord.dispatchBatches || []).length" class="od-tab-count">({{ dispatchRecord.dispatchBatches.length }})</span>
                        </span>
                        <el-table :data="dispatchRecord.dispatchBatches || []" size="mini" border
                            empty-text="No batches recorded yet — scan items on the Dispatch tab.">
                            <el-table-column label="Batch" width="70" align="center">
                                <template slot-scope="b">
                                    <el-link type="primary" :underline="false" @click="openBatchDetail(b.row)">#{{ b.row.batchNo }}</el-link>
                                </template>
                            </el-table-column>
                            <el-table-column label="Date" min-width="150">
                                <template slot-scope="b">{{ dateTimeStr(b.row.at) }}</template>
                            </el-table-column>
                            <!-- A batch a PDA pick made (2026-12-30) is tagged: its
                                 quantities are corrected by picking again. -->
                            <el-table-column label="By" min-width="140">
                                <template slot-scope="b">
                                    {{ b.row.by || '—' }}
                                    <el-tag v-if="b.row.pick" size="mini" effect="plain" class="od-pick-tag"
                                        title="Picked on the PDA. To change its quantities, pick the order again (Picking page or Pick Records).">Pick</el-tag>
                                    <el-tag v-else-if="b.row.manual" size="mini" type="warning" effect="plain" class="od-pick-tag"
                                        title="Marked as dispatched by hand in Sales Orders — no stock deducted">Manual</el-tag>
                                </template>
                            </el-table-column>
                            <el-table-column label="Lines" width="70" align="right">
                                <template slot-scope="b">{{ (b.row.lines || []).length }}</template>
                            </el-table-column>
                            <el-table-column label="Units" width="70" align="right">
                                <template slot-scope="b">{{ b.row.units }}</template>
                            </el-table-column>
                            <!-- Tracking is usually known only after the label
                                 is printed, so it stays editable here. -->
                            <el-table-column label="Tracking #" min-width="180">
                                <template slot-scope="b">
                                    <div class="od-track-cell">
                                        <el-input
                                            :value="trackingDraft(b.row)"
                                            size="mini"
                                            placeholder="Add tracking #"
                                            :disabled="savingTrackingNo === b.row.batchNo"
                                            @input="v => setTrackingDraft(b.row.batchNo, v)"
                                            @keyup.enter.native="saveTracking(b.row)"
                                        />
                                        <el-button
                                            v-if="trackingDirty(b.row)"
                                            size="mini" type="text" icon="el-icon-check"
                                            class="od-track-save"
                                            :loading="savingTrackingNo === b.row.batchNo"
                                            @click="saveTracking(b.row)"
                                        />
                                    </div>
                                </template>
                            </el-table-column>
                            <!-- Zoho stock write-off created when the batch
                                 was recorded. -->
                            <el-table-column label="Stock Adj." width="120" align="center">
                                <template slot-scope="b">
                                    <el-tag v-if="b.row.inventoryAdjustmentId" size="mini" type="success" effect="plain"
                                        :title="'Zoho inventory adjustment ' + b.row.inventoryAdjustmentId">Deducted</el-tag>
                                    <el-tag v-else-if="b.row.inventoryAdjustmentError" size="mini" type="danger" effect="plain"
                                        :title="b.row.inventoryAdjustmentError + (b.row.pick ? ' — retry it in Pick Records' : '')">Failed</el-tag>
                                    <span v-else class="od-dim" :title="b.row.inventoryAdjustmentNote || ''">{{ b.row.manual ? 'Not deducted' : '—' }}</span>
                                </template>
                            </el-table-column>
                            <el-table-column label="" width="190" align="center">
                                <template slot-scope="b">
                                    <el-button size="mini" type="text" icon="el-icon-printer" @click="openPackingList(dispatchRecord, b.row)">Packing List</el-button>
                                    <el-button v-if="!b.row.pick" size="mini" type="text" icon="el-icon-edit" @click="openBatchEdit(b.row)">Edit</el-button>
                                </template>
                            </el-table-column>
                        </el-table>
                    </el-tab-pane>
                </el-tabs>
            </div>
            <span slot="footer">
                <!-- Oscar Mobile's supplier cards print SS-<prefix>-<barcode>:
                     the prefix is typed here (or at upload) and saved on the
                     record — on Enter, when leaving the box, or just before
                     a print. -->
                <div v-if="dispatchTab === 'dispatch' && dispatchRecord && isOscarName(dispatchRecord.customerName)"
                    class="od-rc" :title="returnCodeExample">
                    <span class="od-rc-label">Return code</span>
                    <span class="od-rc-fix">SS-</span>
                    <el-input ref="returnPrefixInput" v-model="returnPrefix.value" size="small" placeholder="e.g. 310826"
                        :class="['od-rc-input', { 'is-missing': !String(dispatchRecord.faultyCodePrefix || '').trim() }]"
                        @keyup.enter.native="saveReturnPrefix(true)" @blur="saveReturnPrefix(false)" />
                    <span class="od-rc-fix">-&lt;barcode&gt;</span>
                    <i v-if="returnPrefix.saving" class="el-icon-loading od-rc-state" />
                    <i v-else-if="returnPrefix.saved" class="el-icon-circle-check od-rc-state od-rc-ok" />
                </div>
                <el-button v-if="!embedded" size="small" @click="dispatchVisible = false">Close</el-button>
                <!-- Item labels straight from the order — no batch needed (the
                     label's date is today). Counts follow the REMAINING
                     quantities so a partial dispatch never double-prints;
                     a fully Dispatched order prints its full ordered
                     quantities instead, so labels stay reprintable.
                     Shown on the Dispatch tab only. -->
                <template v-if="dispatchTab === 'dispatch' && dispatchRecord">
                    <template v-if="isOscarName(dispatchRecord.customerName)">
                        <el-button type="primary" plain size="small" icon="el-icon-printer" :disabled="!dispatchLabelUnits"
                            @click="printAllDispatchOscarBarcodes">Barcode Labels ({{ dispatchLabelUnits * 2 }})</el-button>
                        <el-button type="primary" plain size="small" icon="el-icon-printer" :disabled="!dispatchLabelUnits"
                            @click="printAllDispatchOscarCards">Supplier Cards ({{ dispatchLabelUnits }})</el-button>
                    </template>
                    <el-button v-else type="primary" plain size="small" icon="el-icon-printer" :disabled="!dispatchLabelUnits"
                        @click="printAllDispatchLabels">Print Labels ({{ dispatchLabelUnits }})</el-button>
                </template>
            </span>
        </dispatch-shell>

        <!-- A purchase order line, from its tag on a dispatch line: details
             only, over the dispatch dialog, which stays open (2026-11-02). -->
        <el-dialog :title="poDetail ? 'Purchase Order Line ' + poDetail.orderNo : 'Purchase Order Line'"
            :visible.sync="poDetailVisible" width="660px" top="6vh" append-to-body @close="onDispatchTab">
            <div v-loading="poDetailLoading" class="od-pod">
                <template v-if="poDetail">
                    <el-descriptions :column="2" border size="small">
                        <el-descriptions-item label="Product" :span="2">
                            {{ poDetail.productName || '—' }}<span v-if="poDetail.sku" class="od-pod-sub"> · SKU {{ poDetail.sku }}</span>
                        </el-descriptions-item>
                        <el-descriptions-item label="Status">
                            <span :class="['od-po', 'od-po-static', 'od-po-' + poDetail.status]">{{ poStatusLabel(poDetail.status) }}</span>
                        </el-descriptions-item>
                        <el-descriptions-item label="Category">{{ poDetail.category || '—' }}</el-descriptions-item>
                        <el-descriptions-item label="Ordered qty">{{ poDetail.orderQty }}</el-descriptions-item>
                        <el-descriptions-item label="For">{{ poDetail.forCustomer || '—' }}</el-descriptions-item>
                        <el-descriptions-item v-if="poDetail.canSeePrice" label="Supplier">{{ poDetail.supplier || '—' }}</el-descriptions-item>
                        <el-descriptions-item v-if="poDetail.canSeePrice" label="Unit price">
                            {{ poDetail.unitPrice != null ? yuan(poDetail.unitPrice) : yuan(poDetail.quotedPrice) }}<span v-if="poDetail.unitPrice == null && poDetail.quotedPrice != null" class="od-pod-sub"> quote</span>
                        </el-descriptions-item>
                        <el-descriptions-item v-if="poDetail.canSeePrice" label="Line total" :span="2">{{ yuan(poDetail.lineTotal) }}</el-descriptions-item>
                        <el-descriptions-item label="Placed">{{ fmtWhen(poDetail.orderedAt) }}<span v-if="poDetail.orderedBy" class="od-pod-sub"> · {{ poDetail.orderedBy }}</span></el-descriptions-item>
                        <el-descriptions-item label="Shipped">
                            <template v-if="poDetail.shippedQty != null">{{ poDetail.shippedQty }} · {{ fmtDay(poDetail.shippedAt) }}</template>
                            <template v-else>—</template>
                        </el-descriptions-item>
                        <el-descriptions-item label="Batch">{{ poDetail.batchNo || (poDetail.completed ? 'None, completed by hand' : '—') }}</el-descriptions-item>
                        <el-descriptions-item label="Tracking">
                            <a v-if="poDetail.tracking" class="od-pod-link" :href="dhlLink(poDetail.tracking)" target="_blank" rel="noopener">{{ poDetail.tracking }}</a>
                            <template v-else>—</template>
                        </el-descriptions-item>
                        <el-descriptions-item label="Received">
                            <template v-if="poDetail.receivedAt">{{ poDetail.receivedQty }} · {{ fmtDay(poDetail.receivedAt) }}<span v-if="poDetail.receivedBy" class="od-pod-sub"> · {{ poDetail.receivedBy }}</span></template>
                            <template v-else>—</template>
                        </el-descriptions-item>
                        <el-descriptions-item label="Created">{{ fmtWhen(poDetail.createdAt) }}<span v-if="poDetail.createdBy" class="od-pod-sub"> · {{ poDetail.createdBy }}</span></el-descriptions-item>
                        <el-descriptions-item v-if="poDetail.splitFrom" label="Balance of">{{ poDetail.splitFrom }}</el-descriptions-item>
                        <el-descriptions-item v-if="poDetail.splitTo" label="Balance on">{{ poDetail.splitTo }}</el-descriptions-item>
                    </el-descriptions>
                    <div v-if="poNotes.length" class="od-pod-block">
                        <div class="od-pod-label">Note</div>
                        <div v-for="(n, i) in poNotes" :key="i">{{ n }}</div>
                    </div>
                    <div v-if="poDetail.images && poDetail.images.length" class="od-pod-block">
                        <div class="od-pod-label">Photos</div>
                        <el-image v-for="im in poDetail.images" :key="im.id" :src="im.url" fit="cover" class="od-pod-photo"
                            :preview-src-list="poDetail.images.map(i => i.url)" />
                    </div>
                    <div v-if="poDetail.history && poDetail.history.length" class="od-pod-block">
                        <div class="od-pod-label">History</div>
                        <div v-for="(h, i) in poDetail.history" :key="i" class="od-pod-hist">
                            <span class="od-pod-when">{{ fmtWhen(h.at) }}</span>
                            <b>{{ poActionLabel(h.action) }}</b>
                            <span v-if="h.by" class="od-pod-sub">{{ h.by }}</span>
                            <span v-if="h.detail" class="od-pod-sub">{{ detailText(h.detail) }}</span>
                        </div>
                    </div>
                </template>
            </div>
            <span slot="footer"><el-button size="small" @click="poDetailVisible = false">Close</el-button></span>
        </el-dialog>

        <!-- Batch detail — the items scanned into one recorded batch, with a
             per-item label action. -->
        <el-dialog :title="'Batch #' + (batchDetailBatch ? batchDetailBatch.batchNo : '')"
            :visible.sync="batchDetailVisible" width="760px" append-to-body>
            <template v-if="batchDetailBatch">
                <div class="od-bd-meta">
                    <b>{{ (batchDetailBatch.lines || []).length }}</b> item{{ (batchDetailBatch.lines || []).length === 1 ? '' : 's' }}
                    · <b>{{ batchDetailBatch.units }}</b> unit{{ batchDetailBatch.units === 1 ? '' : 's' }}
                    · {{ dateTimeStr(batchDetailBatch.at) }}
                    <template v-if="batchDetailBatch.by"> · by {{ batchDetailBatch.by }}</template>
                    <template v-if="batchDetailBatch.pick"> · picked on the PDA</template>
                    <template v-if="batchDetailBatch.trackingNo"> · tracking {{ batchDetailBatch.trackingNo }}</template>
                    <template v-if="dispatchRecord && dispatchRecord.faultyCodePrefix"> · faulty prefix <b>{{ dispatchRecord.faultyCodePrefix }}</b></template>
                </div>
                <el-table :data="batchDetailBatch.lines || []" size="mini" border stripe max-height="380">
                    <el-table-column type="index" width="46" align="center" />
                    <el-table-column label="iMobile SKU" min-width="130">
                        <template slot-scope="l"><b>{{ l.row.imbSku || '—' }}</b></template>
                    </el-table-column>
                    <el-table-column label="Barcode" width="130" show-overflow-tooltip>
                        <template slot-scope="l">{{ l.row.sku || '—' }}</template>
                    </el-table-column>
                    <el-table-column label="Description" min-width="210" show-overflow-tooltip>
                        <template slot-scope="l">{{ l.row.description || '—' }}</template>
                    </el-table-column>
                    <el-table-column label="Qty" width="60" align="right">
                        <template slot-scope="l">{{ l.row.qty }}</template>
                    </el-table-column>
                    <el-table-column label="Action" width="110" align="center">
                        <template slot-scope="l">
                            <el-button size="mini" type="text" icon="el-icon-printer"
                                :disabled="!String(l.row.sku || '').trim()"
                                :title="String(l.row.sku || '').trim() ? '' : 'No barcode on this line'"
                                @click="printItemLabel(batchDetailBatch, l.row)">Print Label</el-button>
                        </template>
                    </el-table-column>
                </el-table>
                <!-- what the picker took that is not on the order (a
                     replacement, say): it left with this batch -->
                <div v-if="(batchDetailBatch.extras || []).length" class="od-bd-extras">
                    <b>Also picked, not on the order:</b>
                    <span v-for="(x, i) in batchDetailBatch.extras" :key="i" class="od-bd-extra">{{ x.qty }} × {{ x.sku || x.name }}<template v-if="x.sku && x.name"> — {{ x.name }}</template></span>
                </div>
            </template>
            <span slot="footer">
                <el-button size="small" @click="batchDetailVisible = false">Close</el-button>
                <!-- Oscar prints in two runs (different fill-in stock at the
                     bench): all barcode labels, then all supplier cards. -->
                <template v-if="batchDetailIsOscar">
                    <el-button type="primary" size="small" icon="el-icon-printer"
                        :disabled="!batchDetailLabelCount"
                        @click="printAllOscarBarcodes">Barcode Labels ({{ batchDetailLabelCount * 2 }})</el-button>
                    <el-button type="primary" size="small" icon="el-icon-printer" plain
                        :disabled="!batchDetailLabelCount"
                        @click="printAllOscarCards">Supplier Cards ({{ batchDetailLabelCount }})</el-button>
                </template>
                <el-button v-else type="primary" size="small" icon="el-icon-printer"
                    :disabled="!batchDetailLabelCount"
                    @click="printAllLabels">Print All Labels ({{ batchDetailLabelCount }})</el-button>
            </span>
        </el-dialog>

        <!-- Edit a recorded batch -->
        <el-dialog :title="'Edit Batch #' + (batchEditNo || '')" :visible.sync="batchEditVisible" width="780px" append-to-body>
            <div class="od-up-hint">
                Adjust the quantities picked in this batch — line totals update by the difference.
                Setting a line to 0 removes it; a batch with every line at 0 is deleted.
                Dispatched / Remaining update live as you change the batch qty.
            </div>
            <el-table :data="batchEditLines" size="mini" border>
                <el-table-column label="iMobile SKU" min-width="120">
                    <template slot-scope="l"><b>{{ l.row.imbSku || '—' }}</b></template>
                </el-table-column>
                <el-table-column label="Description" min-width="190" show-overflow-tooltip>
                    <template slot-scope="l">{{ l.row.description || '—' }}</template>
                </el-table-column>
                <el-table-column label="Ordered" width="76" align="right">
                    <template slot-scope="l">{{ l.row.ordered }}</template>
                </el-table-column>
                <el-table-column label="Dispatched" width="94" align="right">
                    <template slot-scope="l">{{ batchEditDispatched(l.row) }}</template>
                </el-table-column>
                <el-table-column label="Remaining" width="90" align="right">
                    <template slot-scope="l">
                        <span :class="{ 'od-dim': batchEditRemaining(l.row) === 0 }">{{ batchEditRemaining(l.row) }}</span>
                    </template>
                </el-table-column>
                <el-table-column label="This Batch" width="150" align="center">
                    <template slot-scope="l">
                        <el-input-number v-model="l.row.qty" :min="0" :max="l.row.maxQty" size="mini" class="od-batch-qty" />
                    </template>
                </el-table-column>
            </el-table>
            <span slot="footer">
                <el-button size="small" @click="batchEditVisible = false">Cancel</el-button>
                <el-button type="primary" size="small" :loading="batchEditSaving" @click="saveBatchEdit">Save</el-button>
            </span>
        </el-dialog>

        <!-- Packing list preview -->
        <el-dialog :title="packTitle" :visible.sync="packVisible" width="60%" top="5vh" append-to-body @close="cleanupPack">
            <div class="od-pack-wrap">
                <iframe v-if="packUrl" :src="packUrl" class="od-pack-frame" title="Packing list" />
            </div>
            <span slot="footer">
                <el-button size="small" icon="el-icon-printer" @click="printPackingList">Print</el-button>
                <el-button size="small" icon="el-icon-download" @click="downloadPackingList">Download</el-button>
                <el-button size="small" @click="packVisible = false">Close</el-button>
            </span>
        </el-dialog>

        <!-- An old record without a sales order gets one (2026-12-30): an
             order with the record's lines, priced with Edit order. New
             records are always made from their order (Sales Orders → New
             Order), so this is only for the ones made before. -->
        <el-dialog :title="'Create Sales Order — ' + (orderFrom.record ? orderFrom.record.invoiceNumber : '')"
            :visible.sync="orderFrom.visible" width="580px" :close-on-click-modal="false">
            <div class="od-up-hint">
                Makes a sales order from this record's
                <b>{{ orderFromLines }}</b> line{{ orderFromLines === 1 ? '' : 's' }} (no prices yet) and ties the two together.
                What was already dispatched stays as it is. Fill in the prices later on Sales Orders.
            </div>
            <el-form label-width="110px" size="small" class="od-up-form" @submit.native.prevent>
                <el-form-item label="Order number">
                    <span class="od-of-auto">Next ISO- number</span>
                    <div class="od-of-hint">Given by the system when the order is made — it can't be changed.</div>
                </el-form-item>
                <el-form-item label="Custom number">
                    <el-input v-model="orderFrom.customNumber" maxlength="60" clearable placeholder="Optional" />
                    <div class="od-of-hint">This record's title, kept as the order's own number. Change it, or clear it for none.</div>
                </el-form-item>
                <el-form-item label="Customer" required>
                    <el-select v-model="orderFrom.customerName" filterable allow-create default-first-option
                        placeholder="Pick a customer — or type a new name" style="width:100%" @change="onOrderFromCustomer">
                        <el-option v-for="c in customerOptions" :key="c" :label="c" :value="c" />
                    </el-select>
                </el-form-item>
                <el-form-item label="Company" required>
                    <el-select v-model="orderFrom.vendor" filterable allow-create default-first-option
                        placeholder="Pick a company — or type a new name" style="width:100%">
                        <el-option v-for="v in vendorOptions" :key="v" :label="v" :value="v" />
                    </el-select>
                </el-form-item>
            </el-form>
            <span slot="footer">
                <el-button size="small" @click="orderFrom.visible = false">Cancel</el-button>
                <el-button type="primary" size="small" :loading="orderFrom.saving"
                    :disabled="!String(orderFrom.customerName || '').trim() || !String(orderFrom.vendor || '').trim()"
                    @click="submitOrderFrom">Create Order</el-button>
            </span>
        </el-dialog>

        <!-- Link a manual record to a real sales order -->
        <el-dialog :title="'Link to Sales Order — ' + (linkRecord ? linkRecord.invoiceNumber : '')"
            :visible.sync="linkVisible" width="680px">
            <div class="od-up-hint">
                For a record made before every dispatch came from a sales order. Links are just relationships —
                the record stays here and the warehouse keeps dispatching from it. Linking a <b>customer</b> lets
                that customer's portal login follow the dispatch status; linking a <b>sales order</b> also adopts
                that order's customer.
            </div>
            <div class="od-link-customer">
                <span class="od-link-label">Customer</span>
                <el-select :value="linkRecord ? linkRecord.customerName : ''" filterable clearable
                    size="small" style="flex:1" placeholder="No customer linked — pick one"
                    :loading="customerSaving" :disabled="customerSaving"
                    @change="setCustomer">
                    <el-option v-for="c in customerOptions" :key="c" :label="c" :value="c" />
                </el-select>
            </div>
            <el-alert v-if="linkRecord && linkRecord.linkedInvoiceNumber" type="info" :closable="false" show-icon class="od-link-current">
                <template slot="title">
                    Currently linked to <b>{{ linkRecord.linkedInvoiceNumber }}</b>
                    <el-button type="text" size="mini" class="od-unlink-btn" :loading="linkSavingId === 'unlink'" @click="doUnlink">Unlink</el-button>
                </template>
            </el-alert>
            <div class="od-link-search">
                <el-input v-model="linkSearch" size="small" clearable placeholder="Search sales orders by invoice # / customer…"
                    prefix-icon="el-icon-search" @keyup.enter.native="searchLinkOrders" />
                <el-button size="small" type="primary" :loading="linkLoading" @click="searchLinkOrders">Search</el-button>
            </div>
            <el-table v-loading="linkLoading" :data="linkResults" size="mini" border empty-text="No matching sales orders">
                <el-table-column prop="invoiceNumber" label="Invoice #" min-width="160" show-overflow-tooltip />
                <el-table-column prop="customerName" label="Customer" min-width="150" show-overflow-tooltip>
                    <template slot-scope="s">{{ s.row.customerName || '—' }}</template>
                </el-table-column>
                <el-table-column label="Date" width="100">
                    <template slot-scope="s">{{ dateStr(s.row) }}</template>
                </el-table-column>
                <el-table-column label="Items" width="70" align="right">
                    <template slot-scope="s">{{ s.row.lineItemCount == null ? '—' : s.row.lineItemCount }}</template>
                </el-table-column>
                <el-table-column label="" width="90" align="center">
                    <template slot-scope="s">
                        <el-button size="mini" type="primary" plain :loading="linkSavingId === s.row._id"
                            @click="doLink(s.row)">Link</el-button>
                    </template>
                </el-table-column>
            </el-table>
            <span slot="footer">
                <el-button size="small" @click="linkVisible = false">Close</el-button>
            </span>
        </el-dialog>
    </div>
</template>

<script>
import { getInflowDispatchPoLines, getInflowDispatchPoLine, getInflowDispatch, createInflowDispatchBatch, updateInflowDispatchBatch, createInflowOrderFromDispatch, linkInflowDispatchUpload, setInflowDispatchCustomer, setInflowDispatchReturnCode, renameInflowDispatchUpload, deleteInflowDispatchUpload, getInflowOrders, getInflowFilters, saveInflowSkuMapping, setInflowDispatchLineSku, closeInflowDispatch, reopenInflowDispatch } from '@/api/inflow'
import { searchProducts } from '@/api/zoho/products/product'
import { buildPackingListPdf, packingListFileName, buildRemainingListPdf, remainingListFileName } from '@/utils/dispatchPackingListPdf'
import { buildItemLabelPdf, itemLabelFileName, buildBatchLabelsPdf, batchLabelsFileName, batchLabelCount, isOscarCustomer, buildOscarItemLabelsPdf, buildOscarBarcodeLabelsPdf, buildOscarCardLabelsPdf } from '@/utils/dispatchItemLabelPdf'
import { createOrders } from '@/api/sparePartsPurchase'
import { ACTION_LABELS, fmtDay, fmtWhen, yuan, dhlLink, detailText } from '@/views/sparePartsPurchase/shared'
import { hasPermission } from '@/utils/permission'
import DispatchShell from './components/DispatchShell'

export default {
    name: 'InflowOrderDispatch',
    components: { DispatchShell },
    props: {
        // the work screen alone, in the page it is put in (no list, no dialog)
        embedded: { type: Boolean, default: false },
        // …for this sales order's dispatch record
        orderId: { type: String, default: '' }
    },
    data() {
        return {
            embedLoading: false,
            loading: false,
            rows: [],
            total: 0,
            query: { page: 1, pageSize: 25, search: '', customer: '', status: ['pending', 'partial'] },
            // Dispatch dialog + scan-to-batch state. batchQty maps
            // lineIndex → qty for the batch being built.
            dispatchVisible: false,
            dispatchRecord: null,
            // Display order of the dialog's line rows, as ORIGINAL lineItems
            // indexes. Seeded on open (completed lines sink to the bottom)
            // and re-shuffled on scan (the scanned line jumps to the top).
            // All batch/API operations stay keyed by the original index.
            lineOrder: [],
            dispatchTab: 'dispatch',
            // Line list filter: all | remaining (still units to pick) |
            // fulfilled (fully dispatched). Based on RECORDED quantities —
            // a line stays under Remaining until its batch is recorded.
            lineFilter: 'all',
            scanCode: '',
            batchQty: {},
            batchSaving: false,
            poSaving: false,
            // the purchase order lines raised from the open record, by customer SKU
            poLines: [],
            // one of them in full, the popup from its tag
            poDetail: null,
            poDetailVisible: false,
            poDetailLoading: false,
            // Per-batch tracking-number drafts, edited on the Recorded
            // Batches tab (the number is only known once the courier label
            // exists, i.e. after the batch is recorded).
            trackingDrafts: {},
            savingTrackingNo: null,
            // Inline SKU mapping drafts (same editor as the SKU Mapping
            // page), keyed by ORIGINAL line index. Kept outside the
            // computed displayLines copies so typing survives re-renders.
            skuDrafts: {},
            savingLineIdx: null,
            // Edit-batch dialog
            // Batch detail dialog — the clicked batch row (read-only view).
            batchDetailVisible: false,
            batchDetailBatch: null,
            // Inline rename of the record title in the dialog header.
            titleEdit: { on: false, value: '', saving: false },
            // Oscar Mobile return-code prefix, as typed in the dialog footer
            returnPrefix: { value: '', saving: false, saved: false },
            batchEditVisible: false,
            batchEditNo: null,
            batchEditLines: [],
            batchEditSaving: false,
            // PDF preview (packing list / remaining items). packBuild is a
            // closure that rebuilds the current document — print and
            // download rerun it, so one dialog serves both kinds.
            packVisible: false,
            packTitle: '',
            packUrl: '',
            packBuild: null,
            packFileName: '',
            // InFlow customer names, for the customer link pickers.
            customerOptions: [],
            customerSaving: false,
            // suppliers, for the order made from an old record
            vendorOptions: [],
            defaultVendor: '',
            customerVendors: {},
            // "Create Order" on an old record without one
            orderFrom: { visible: false, saving: false, record: null, customNumber: '', customerName: '', vendor: '' },
            orderFromAutoVendor: '',
            // Link dialog
            linkVisible: false,
            linkRecord: null,
            linkSearch: '',
            linkResults: [],
            linkLoading: false,
            linkSavingId: null
        }
    },
    computed: {
        // what the order window shows of this record: it is told when any of it changes
        embedSig() {
            const d = this.dispatchRecord
            if (!d) return ''
            return [d._id, d.dispatchStatus, d.dispatchedQty, d.orderedQty, (d.dispatchBatches || []).length, d.closed ? 1 : 0].join('|')
        },
        // may raise Spare Parts Purchase lines (iMobile staff and the parts supplier; not the front desk)
        poNotes() {
            const d = this.poDetail || {}
            return [d.note, d.shortageNote, d.cancelNote].filter(Boolean)
        },
        canRaisePo() {
            const mine = this.$store.getters.permissions
            return hasPermission(mine, 'spp:order:add') || hasPermission(mine, 'spp:order:create')
        },
        // "e.g. SS-310826-6971234567890" from the first line with a barcode
        returnCodeExample() {
            const li = ((this.dispatchRecord && this.dispatchRecord.lineItems) || []).find(l => String(l.sku || '').trim())
            const prefix = String(this.returnPrefix.value || '').trim() || '<prefix>'
            return `Printed on each supplier card as SS-<prefix>-<barcode>${li ? `, e.g. SS-${prefix}-${String(li.sku).trim()}` : ''}`
        },
        // lines the order made from the old record will get
        orderFromLines() {
            const rec = this.orderFrom.record
            return ((rec && rec.lineItems) || []).filter(li => li && !li.removed && Number(li.quantity) > 0).length
        },
        // Labels "Print All" would produce for the open batch: one per unit,
        // barcode-less lines excluded. (Oscar: ×2 for barcodes, ×1 for cards.)
        batchDetailLabelCount() {
            return batchLabelCount(this.batchDetailBatch)
        },
        // Units the Dispatch tab's pre-batch label print covers: remaining
        // quantity across lines that have a barcode.
        // The open record was closed with quantity still to dispatch.
        dispatchClosed() {
            return !!(this.dispatchRecord && this.dispatchRecord.dispatchStatus === 'closed')
        },
        dispatchLabelUnits() {
            const rec = this.dispatchRecord
            if (!rec) return 0
            return (rec.lineItems || []).reduce((s, li) =>
                s + (String((li && li.sku) || '').trim() ? this.labelQtyOf(li) : 0), 0)
        },
        batchDetailIsOscar() {
            return isOscarCustomer(this.dispatchRecord && this.dispatchRecord.customerName)
        },
        batchUnits() {
            return Object.values(this.batchQty).reduce((s, q) => s + (Number(q) || 0), 0)
        },
        // The dialog's rows in display order. Each row is a copy of its
        // line item carrying __idx (the original lineItems index) so the
        // batch map and the API keep pointing at the right line no matter
        // how the rows are rearranged.
        displayLines() {
            const items = (this.dispatchRecord && this.dispatchRecord.lineItems) || []
            return this.lineOrder
                // a line taken off the order stays in the record (so the
                // other lines keep their place) but is not shown
                .filter(i => items[i] && !items[i].removed)
                .filter(i => {
                    if (this.lineFilter === 'remaining') return this.remainingOf(items[i]) > 0
                    if (this.lineFilter === 'fulfilled') return this.remainingOf(items[i]) === 0
                    return true
                })
                .map(i => Object.assign({ __idx: i }, items[i]))
        },
        remainingCount() {
            const items = (this.dispatchRecord && this.dispatchRecord.lineItems) || []
            return items.filter(li => this.remainingOf(li) > 0).length
        },
        // Units still to dispatch across the whole record — drives Auto Fulfill.
        totalRemaining() {
            const items = (this.dispatchRecord && this.dispatchRecord.lineItems) || []
            return items.reduce((s, li) => s + this.remainingOf(li), 0)
        },
        fulfilledCount() {
            const items = (this.dispatchRecord && this.dispatchRecord.lineItems) || []
            return items.filter(li => li && !li.removed && this.remainingOf(li) === 0).length
        }
    },
    watch: {
        orderId() { if (this.embedded) this.loadEmbedded() },
        // embedded: the order window follows what is done here
        embedSig(v, was) { if (this.embedded && was && v && v !== was) this.$emit('changed') }
    },
    created() {
        if (this.embedded) { this.loadEmbedded(); return }
        this.applyRouteSearch()
        this.load()
        this.loadCustomers()
    },
    // Page is kept alive — refresh when the user navigates back, applying
    // any search handed over via the route (e.g. an Owing Stocks chip).
    activated() {
        if (this.embedded) return
        this.applyRouteSearch()
        this.load()
    },
    methods: {
        // Owing Stocks (and other pages) can deep-link here with ?search=…
        // Applied once, then stripped from the URL so clearing the box
        // doesn't get overridden on the next keep-alive activation.
        applyRouteSearch() {
            const s = this.$route.query && this.$route.query.search
            if (s) {
                this.query.search = String(s)
                this.query.page = 1
                this.$router.replace({ query: {} })
            }
        },
        // Embedded: the one record of this.orderId, opened straight away.
        // keep = refresh it where it stands (tab and filter stay).
        async loadEmbedded(keep) {
            if (!this.orderId) { this.resetDispatch(); return }
            const id = this.orderId
            this.embedLoading = true
            try {
                const r = await getInflowDispatch({ orderId: id, page: 1, pageSize: 1, status: '' })
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                if (id !== this.orderId) return
                const row = (r.rows || [])[0]
                if (!row) { this.resetDispatch(); return }
                if (keep && this.dispatchRecord && String(this.dispatchRecord._id) === String(row._id)) {
                    this.dispatchRecord = row
                    if (this.lineOrder.length !== (row.lineItems || []).length) this.lineOrder = this.sortedLineOrder(row.lineItems || [])
                } else {
                    this.openDispatch(row)
                }
            } catch (e) {
                this.$message.error(this.msg(e, 'Failed to load the dispatch record'))
            } finally {
                this.embedLoading = false
            }
        },
        async load() {
            if (this.embedded) { await this.loadEmbedded(true); this.$emit('changed'); return }
            this.loading = true
            try {
                // The status ticks travel as a comma list.
                const r = await getInflowDispatch({ ...this.query, status: (this.query.status || []).join(',') })
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.rows = r.rows || []
                this.total = r.total || 0
            } catch (e) {
                this.$message.error(this.msg(e, 'Failed to load dispatch orders'))
            } finally {
                this.loading = false
            }
        },
        reload() { this.query.page = 1; this.load() },
        onPage(p) { this.query.page = p; this.load() },
        onSize(s) { this.query.pageSize = s; this.query.page = 1; this.load() },
        lineDone(li) { return Number(li.dispatchedQty) >= (Number(li.quantity) || 0) && Number(li.quantity) > 0 },
        // a record's lines that are still on its order
        liveCount(rec) { return ((rec && rec.lineItems) || []).filter(li => li && !li.removed).length },
        // The sales-order id behind a row: the row itself for order records,
        // the linked order for manual records (null when unlinked).
        orderIdOf(row) {
            if (!row) return null
            if (row.recordType === 'manual') return row.linkedOrderId || null
            return row._id
        },
        goOrderDetail(row) {
            const id = this.orderIdOf(row)
            if (!id) return
            this.$router.push({ path: '/inflow/salesOrders', query: { open: String(id) } })
        },
        remainingOf(li) {
            return Math.max(0, (Number(li.quantity) || 0) - (Number(li.dispatchedQty) || 0))
        },
        // How many labels a line gets from the footer buttons. While the
        // order is mid-dispatch that's the REMAINING units, so a partial
        // dispatch never double-prints; once nothing remains (the order is
        // Dispatched) it falls back to the full ordered quantity so labels
        // can still be (re)printed for the whole order.
        labelQtyOf(li) {
            const rem = this.remainingOf(li)
            if (this.totalRemaining > 0) return rem
            return Math.max(0, Number(li.quantity) || 0)
        },
        // ── Dispatch dialog + scan-to-batch ──────────────────────────
        openDispatch(row) {
            this.dispatchRecord = row
            this.loadPoLines(row)
            this.returnPrefix = { value: row.faultyCodePrefix || '', saving: false, saved: false }
            this.lineOrder = this.sortedLineOrder(row.lineItems || [])
            this.dispatchTab = 'dispatch'
            this.lineFilter = 'all'
            this.batchQty = {}
            this.trackingDrafts = {}
            this.savingTrackingNo = null
            this.skuDrafts = {}
            this.savingLineIdx = null
            this.scanCode = ''
            this.dispatchVisible = true
            this.$nextTick(() => {
                this.$refs.scanInput && this.$refs.scanInput.focus()
            })
        },
        // Coming back to the Dispatch tab puts the cursor straight back in
        // the scan box so the scanner keeps working without a click.
        onDispatchTab() {
            if (this.dispatchTab === 'dispatch') {
                this.$nextTick(() => {
                    this.$refs.scanInput && this.$refs.scanInput.focus()
                })
            }
        },
        // Open-time ordering: still-to-pick lines first (original order),
        // fully dispatched lines at the bottom.
        sortedLineOrder(items) {
            const open = []
            const done = []
            items.forEach((li, i) => (this.lineDone(li) ? done : open).push(i))
            return open.concat(done)
        },
        resetDispatch() {
            this.dispatchRecord = null
            this.poLines = []
            this.returnPrefix = { value: '', saving: false, saved: false }
            this.titleEdit = { on: false, value: '', saving: false }
            this.lineOrder = []
            this.batchQty = {}
            this.trackingDrafts = {}
            this.savingTrackingNo = null
            this.skuDrafts = {}
            this.savingLineIdx = null
            this.scanCode = ''
        },
        // Row background reflects dispatch progress: green = fulfilled,
        // yellow = partially dispatched, none = untouched. Rows in the
        // current (unrecorded) batch get a blue left-edge marker on top.
        lineRowClass({ row }) {
            const cls = []
            if (Number(row.quantity) > 0 && this.remainingOf(row) === 0) cls.push('od-line-full')
            else if (Number(row.dispatchedQty) > 0) cls.push('od-line-partial')
            if (this.batchQty[row.__idx]) cls.push('od-line-in-batch')
            return cls.join(' ')
        },
        // One scan = +1 on the matching line. Matches the iMobile SKU
        // (case-insensitive) or the barcode; duplicate-SKU lines fill up
        // in order — the first line with room left takes the unit.
        handleScan() {
            const code = this.scanCode.trim()
            if (!code) return
            const items = (this.dispatchRecord && this.dispatchRecord.lineItems) || []
            const lower = code.toLowerCase()
            const matches = []
            items.forEach((li, idx) => {
                if (!li || li.removed) return
                const bySku = li.imbSku && String(li.imbSku).toLowerCase() === lower
                const byBarcode = li.sku && String(li.sku) === code
                if (bySku || byBarcode) matches.push(idx)
            })
            if (!matches.length) {
                this.$message.error(`No line item matches "${code}"`)
                this.scanCode = ''
                return
            }
            const idx = matches.find(i => {
                const li = items[i]
                return this.remainingOf(li) - (Number(this.batchQty[i]) || 0) > 0
            })
            if (idx === undefined) {
                this.$message.warning(`"${code}" is already fully dispatched (including this batch).`)
                this.scanCode = ''
                return
            }
            this.$set(this.batchQty, idx, (Number(this.batchQty[idx]) || 0) + 1)
            // Bring the scanned line to the top of the list (and scroll
            // there) so the picker always sees what they just scanned.
            this.lineOrder = [idx, ...this.lineOrder.filter(i => i !== idx)]
            this.$nextTick(() => {
                const t = this.$refs.linesTable
                if (t && t.bodyWrapper) t.bodyWrapper.scrollTop = 0
            })
            this.scanCode = ''
        },
        setBatchQty(idx, v) {
            const li = (this.dispatchRecord && this.dispatchRecord.lineItems || [])[idx]
            if (!li) return
            const qty = Math.min(Math.max(0, Number(v) || 0), this.remainingOf(li))
            if (qty <= 0) {
                this.$delete(this.batchQty, idx)
            } else {
                this.$set(this.batchQty, idx, qty)
            }
        },
        async recordBatch() {
            if (!this.dispatchRecord || !this.batchUnits) return
            const lines = Object.keys(this.batchQty)
                .map(k => ({ lineIndex: Number(k), qty: Number(this.batchQty[k]) }))
                .filter(l => l.qty > 0)
            await this.submitBatchLines(lines)
        },
        // Auto Fulfill — one batch covering every line's remaining units,
        // so the record completes with a normal batch entry + packing list.
        autoFulfill() {
            if (!this.dispatchRecord) return
            const items = this.dispatchRecord.lineItems || []
            const lines = []
            items.forEach((li, idx) => {
                const rem = this.remainingOf(li)
                if (rem > 0) lines.push({ lineIndex: idx, qty: rem })
            })
            if (!lines.length) return
            const units = lines.reduce((s, l) => s + l.qty, 0)
            this.$confirm(
                `Dispatch ALL remaining stock — ${units} unit${units === 1 ? '' : 's'} across ${lines.length} line${lines.length === 1 ? '' : 's'}? This records a batch and generates its packing list.`,
                'Fulfill Order',
                { type: 'warning', confirmButtonText: 'Fulfill', cancelButtonText: 'Cancel' }
            ).then(() => this.submitBatchLines(lines, { autoFulfill: true })).catch(() => {})
        },
        async submitBatchLines(lines, { autoFulfill = false } = {}) {
            if (!this.dispatchRecord || !lines.length) return
            this.batchSaving = true
            try {
                const r = await createInflowDispatchBatch(this.dispatchRecord._id, {
                    lines,
                    type: this.dispatchRecord.recordType === 'manual' ? 'manual' : undefined,
                    // Auto Fulfill also prunes PENDING SKU-map entries for
                    // barcodes this record never needed mapped.
                    autoFulfill: autoFulfill || undefined
                })
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.applyUpdatedRecord(r.record)
                this.batchQty = {}
                const bits = [`Batch #${r.batch.batchNo} recorded — ${r.batch.units} units`]
                if (r.mappingsRemoved) bits.push(`${r.mappingsRemoved} pending SKU mapping${r.mappingsRemoved === 1 ? '' : 's'} removed`)
                const adj = r.adjustment || {}
                if (adj.id) bits.push('stock deducted in Zoho')
                this.$message.success(bits.join(' · '))
                // Stock deduction is best-effort — surface a failure clearly
                // rather than letting it pass as a clean batch.
                if (adj.error) {
                    this.$message.warning(`Batch saved, but the Zoho stock deduction failed: ${adj.error}`)
                } else if (adj.skipped) {
                    this.$message.warning(`Batch saved, but no stock was deducted — ${adj.message}`)
                } else if (adj.id && (adj.notFound || []).length) {
                    this.$message.warning(`Stock deducted, except these SKUs weren't found in Zoho: ${adj.notFound.join(', ')}`)
                }
                this.openPackingList(this.dispatchRecord, r.batch)
            } catch (e) {
                if (e && e.response && e.response.status === 409) {
                    // reported by the request layer; the open copy is stale
                    this.dispatchVisible = false
                    this.load()
                } else {
                    this.$message.error(this.msg(e, 'Failed to record batch'))
                }
            } finally {
                this.batchSaving = false
            }
        },
        // Merge the server's post-batch document back into the live row so
        // the dialog AND the list behind it update without a reload.
        applyUpdatedRecord(updated) {
            if (!updated || !this.dispatchRecord) return
            this.$set(this.dispatchRecord, 'lineItems', updated.lineItems || [])
            this.$set(this.dispatchRecord, 'dispatchBatches', updated.dispatchBatches || [])
            // Line count never changes on a batch save, but if it ever did
            // the display order must not point at ghost indexes.
            if (this.lineOrder.length !== (updated.lineItems || []).length) {
                this.lineOrder = this.sortedLineOrder(updated.lineItems || [])
            }
            const items = this.dispatchRecord.lineItems || []
            const ordered = items.reduce((s, li) => s + (Number(li.quantity) || 0), 0)
            const dispatched = items.reduce((s, li) => s + (Number(li.dispatchedQty) || 0), 0)
            this.$set(this.dispatchRecord, 'orderedQty', ordered)
            this.$set(this.dispatchRecord, 'dispatchedQty', dispatched)
            this.$set(this.dispatchRecord, 'dispatchStatus',
                // a line over its quantity never makes up for one that is short
                (() => {
                    const short = items.some(li => li && !li.removed && this.remainingOf(li) > 0)
                    return this.dispatchRecord.closed && short ? 'closed' : dispatched <= 0 ? 'pending' : short ? 'partial' : 'dispatched'
                })())
        },
        // ── Inline SKU editing in the dispatch dialog ────────────────
        // Any line can take a SKU here. With a barcode the save goes into
        // the global SKU Mapping list AND stamps matching lines on dispatch
        // records (never on sales orders); without one there's nothing to
        // hang a mapping on, so the SKU lands on this line only.
        canMapLine(li) {
            return !!li
        },
        skuDraft(row) {
            const d = this.skuDrafts[row.__idx]
            return d !== undefined ? d : (row.imbSku || '')
        },
        setSkuDraft(idx, v) {
            this.$set(this.skuDrafts, idx, v)
        },
        lineSkuDirty(row) {
            const d = this.skuDrafts[row.__idx]
            if (d === undefined) return false
            const t = String(d).trim()
            return !!t && t !== String(row.imbSku || '')
        },
        onLineSkuPicked(row, item) {
            if (!item || !item.sku) {
                this.$message.warning(`"${(item && item.name) || 'This product'}" has no SKU in Zoho — add one there first.`)
                this.$set(this.skuDrafts, row.__idx, row.imbSku || '')
                return
            }
            this.$set(this.skuDrafts, row.__idx, item.sku)
            this.saveLineSku(row.__idx)
        },
        async saveLineSku(idx) {
            const items = (this.dispatchRecord && this.dispatchRecord.lineItems) || []
            const line = items[idx]
            if (!line || this.savingLineIdx != null) return
            const draft = this.skuDrafts[idx]
            const sku = String(draft !== undefined ? draft : line.imbSku || '').trim()
            if (!sku || sku === String(line.imbSku || '')) return
            const barcode = line.sku
            this.savingLineIdx = idx
            try {
                if (!barcode) {
                    // No barcode → nothing to map globally. The SKU lands on
                    // this one line and SKU Mapping is left alone.
                    const r = await setInflowDispatchLineSku(this.dispatchRecord._id, { lineIndex: idx, sku })
                    if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                    this.$set(line, 'imbSku', sku)
                    this.$delete(this.skuDrafts, idx)
                    this.$message.success('SKU saved on this line')
                    return
                }
                const r = await saveInflowSkuMapping({
                    barcode,
                    sku,
                    description: line.description || ''
                })
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                // The retro-apply already stamped this order in Mongo —
                // mirror it on every line of the open record with this
                // barcode so the dialog (and scan matching) update live.
                items.forEach((li, i) => {
                    if (li && li.sku === barcode) {
                        this.$set(li, 'imbSku', sku)
                        this.$delete(this.skuDrafts, i)
                    }
                })
                this.$message.success('Mapped — SKU Mapping updated')
            } catch (e) {
                this.$message.error(this.msg(e, 'Failed to save mapping'))
            } finally {
                this.savingLineIdx = null
            }
        },
        async fetchSkuSuggestions(query, cb) {
            const q = (query || '').trim()
            if (!q) { cb([]); return }
            try {
                const res = await searchProducts(q)
                if (!res || !res.success) { cb([]); return }
                const products = Array.isArray(res.data) ? res.data : []
                cb(products.map(p => ({
                    name: p.name || p.product_name || p.title || '',
                    sku: p.sku
                        || (Array.isArray(p.skus) && p.skus[0] && p.skus[0].sku)
                        || (p.variants && p.variants[0] && p.variants[0].sku)
                        || '',
                    imgUrl: this.extractProductImage(p)
                })))
            } catch (e) {
                console.error('Product search failed:', e)
                cb([])
            }
        },
        extractProductImage(p) {
            const BASE = 'https://www.imobilestore.com.au'
            const toAbsolute = (path) => {
                if (!path) return ''
                if (/^https?:\/\//i.test(path)) return path
                return BASE + (path.startsWith('/') ? '' : '/') + path
            }
            if (Array.isArray(p.documents) && p.documents[0]) {
                const d = p.documents[0]
                if (d.file_name && d.document_id) {
                    return `${BASE}/product-images/${d.file_name}/${d.document_id}/100x100`
                }
            }
            if (Array.isArray(p.images) && p.images[0]) {
                const i = p.images[0]
                return toAbsolute(i.image_url || i.url || i.path || i.image_path || '')
            }
            return toAbsolute(p.image_url || p.image || p.image_path || '')
        },
        onSuggestionImgError(e) {
            if (e && e.target) e.target.style.display = 'none'
        },
        // ── Tracking number on a recorded batch ──────────────────────
        trackingDraft(batch) {
            const d = this.trackingDrafts[batch.batchNo]
            return d !== undefined ? d : (batch.tracking || '')
        },
        setTrackingDraft(batchNo, v) {
            this.$set(this.trackingDrafts, batchNo, v)
        },
        trackingDirty(batch) {
            const d = this.trackingDrafts[batch.batchNo]
            return d !== undefined && String(d).trim() !== String(batch.tracking || '')
        },
        async saveTracking(batch) {
            if (!this.dispatchRecord || !this.trackingDirty(batch)) return
            const tracking = String(this.trackingDrafts[batch.batchNo] || '').trim()
            this.savingTrackingNo = batch.batchNo
            try {
                const r = await updateInflowDispatchBatch(this.dispatchRecord._id, batch.batchNo, {
                    tracking,
                    type: this.dispatchRecord.recordType === 'manual' ? 'manual' : undefined
                })
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.applyUpdatedRecord(r.record)
                this.$delete(this.trackingDrafts, batch.batchNo)
                this.$message.success(tracking ? `Tracking saved for batch #${batch.batchNo}` : 'Tracking cleared')
            } catch (e) {
                this.$message.error(this.msg(e, 'Failed to save tracking number'))
            } finally {
                this.savingTrackingNo = null
            }
        },
        // ── Edit a recorded batch ────────────────────────────────────
        openBatchDetail(batch) {
            this.batchDetailBatch = batch
            this.batchDetailVisible = true
        },
        // One label per UNIT across the whole batch (qty 5 → 5 copies);
        // barcode-less lines aren't printable and are left out.
        printAllLabels() {
            const batch = this.batchDetailBatch
            if (!batch || !this.batchDetailLabelCount) return
            const skipped = (batch.lines || []).filter(l => !String(l.sku || '').trim()).length
            if (skipped) {
                this.$message.warning(`${skipped} line${skipped === 1 ? ' has' : 's have'} no barcode and won't print.`)
            }
            const rec = this.dispatchRecord || {}
            this.showPdf(
                () => buildBatchLabelsPdf({ record: rec, batch }),
                batchLabelsFileName(rec, batch),
                `Labels — ${rec.invoiceNumber} · Batch #${batch.batchNo} (${this.batchDetailLabelCount} labels)`
            )
        },
        // ── Oscar batch printing: two separate runs ───────────────────
        // Barcode labels (2 per unit — no prefix needed, the label carries
        // only the item barcode)…
        printAllOscarBarcodes() {
            const batch = this.batchDetailBatch
            if (!batch || !this.batchDetailLabelCount) return
            const rec = this.dispatchRecord || {}
            this.showPdf(
                () => buildOscarBarcodeLabelsPdf({ batch }),
                batchLabelsFileName(rec, batch).replace(/\.pdf$/, '_barcodes.pdf'),
                `Barcode Labels — ${rec.invoiceNumber} · Batch #${batch.batchNo} (${this.batchDetailLabelCount * 2} labels)`
            )
        },
        // …and supplier cards (1 per unit — the return code needs the prefix).
        printAllOscarCards() {
            const batch = this.batchDetailBatch
            if (!batch || !this.batchDetailLabelCount) return
            if (this.oscarPrefixMissing()) return
            const rec = this.dispatchRecord || {}
            this.showPdf(
                () => buildOscarCardLabelsPdf({ record: rec, batch }),
                batchLabelsFileName(rec, batch).replace(/\.pdf$/, '_cards.pdf'),
                `Supplier Cards — ${rec.invoiceNumber} · Batch #${batch.batchNo} (${this.batchDetailLabelCount} cards)`
            )
        },
        // Per-item 50×40mm label (Best Sourcing 100×50, 2026-11-05 — the
        // record's customer picks it): description on top, Code 128 of the item
        // barcode, PO number + dispatched date in the footer. Uses the same
        // PDF preview dialog as the packing list.
        printItemLabel(batch, line) {
            if (!String(line.sku || '').trim()) {
                this.$message.warning('This line has no barcode to print.')
                return
            }
            const rec = this.dispatchRecord || {}
            // Oscar Mobile gets the 100×50mm pair: item label + Supplier
            // Item Card with the SS-<prefix>-<barcode> return code.
            if (this.isOscarName(rec.customerName)) {
                if (this.oscarPrefixMissing()) return
                this.showPdf(
                    () => buildOscarItemLabelsPdf({ record: rec, line }),
                    itemLabelFileName(rec, line),
                    `Labels — ${line.sku} · item ×2 + supplier card`
                )
                return
            }
            this.showPdf(
                () => buildItemLabelPdf({ record: rec, batch, line }),
                itemLabelFileName(rec, line),
                `Label — ${line.sku} · Batch #${batch.batchNo}`
            )
        },
        isOscarName(name) {
            return isOscarCustomer(name)
        },
        // ── Spare Parts Purchase lines from this record (2026-10-14) ──
        // The line goes under the iMobile SKU (the register names the item);
        // it remembers whose order it serves (forCustomer — OSCAR for Oscar
        // Mobile, whose labels then print the Order Dispatch way) and the
        // line as the customer wrote it (barcode + description).
        poPayload(line, qty) {
            const rec = this.dispatchRecord || {}
            return {
                sku: String(line.imbSku || '').trim(),
                productName: String(line.description || '').trim(),
                orderQty: qty,
                forCustomer: this.isOscarName(rec.customerName) ? 'OSCAR' : '',
                dispatchRef: {
                    recordId: String(rec._id || ''), invoiceNumber: rec.invoiceNumber || '', customerName: rec.customerName || '',
                    faultyCodePrefix: rec.faultyCodePrefix || '', customerSku: line.sku || '', customerDescription: line.description || ''
                }
            }
        },
        // ── the purchase status of each line (2026-10-14) ──
        async loadPoLines(rec) {
            this.poLines = []
            if (!rec || !rec._id) return
            try {
                const r = await getInflowDispatchPoLines(rec._id)
                if (this.dispatchRecord && String(this.dispatchRecord._id) === String(rec._id)) this.poLines = (r && r.lines) || []
            } catch (e) { /* the chips are a nicety */ }
        },
        poFor(line) {
            const key = String(line.sku || '').trim()
            if (!key) return []
            return this.poLines.filter(p => String(p.customerSku || '').trim() === key)
        },
        poStatusLabel(s) {
            return { pending: 'Pending', toConfirm: 'To confirm', ordered: 'Ordered', shortage: 'Shortage', shipped: 'Shipped', received: 'Received', cancelled: 'Cancelled' }[s] || s
        },
        // A short-shipped line keeps its ordered qty (the remainder is a second
        // line), so the tag shows what actually shipped / arrived.
        poQty(p) {
            if (p.status === 'received' && p.receivedQty != null) return p.receivedQty
            if ((p.status === 'shipped' || p.status === 'received') && p.shippedQty != null) return p.shippedQty
            return p.orderQty
        },
        poTitle(p) {
            const bits = [`${p.orderNo} — ${this.poStatusLabel(p.status)} · ordered ${p.orderQty}`]
            if (p.batchNo) bits.push(`batch ${p.batchNo}`)
            if (p.shippedQty != null) bits.push(`shipped ${p.shippedQty}`)
            if (p.receivedQty != null) bits.push(`received ${p.receivedQty}`)
            if (p.forCustomer) bits.push(`for ${p.forCustomer}`)
            return bits.join(' · ') + ' — click for details'
        },
        async openPo(p) {
            this.poDetail = null
            this.poDetailVisible = true
            this.poDetailLoading = true
            try {
                const r = await getInflowDispatchPoLine(this.dispatchRecord._id, p.orderNo)
                this.poDetail = (r && r.line) || null
            } catch (e) {
                // the request layer has already shown the error
                this.poDetailVisible = false
            } finally {
                this.poDetailLoading = false
            }
        },
        poActionLabel(a) {
            return ACTION_LABELS[a] || a
        },
        fmtDay, fmtWhen, yuan, dhlLink, detailText,
        async submitPo(lines) {
            this.poSaving = true
            try {
                const r = await createOrders(lines)
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.loadPoLines(this.dispatchRecord)
                const made = (r.orderNos || []).join(', ')
                const skipped = (r.skipped || []).map(s => `${s.sku || s.customerSku} (${s.orderNo})`).join(', ')
                if (r.created) this.$message.success(`${r.created} purchase order line${r.created === 1 ? '' : 's'} created: ${made}`)
                if (skipped) this.$message.info(`Already on an open purchase order line: ${skipped}`)
                if (!r.created && !skipped) this.$message.info('Nothing created')
            } catch (e) {
                this.$message.error((e.response && e.response.data && e.response.data.message) || e.message || 'Failed to create the purchase order line')
            } finally {
                this.poSaving = false
            }
        },
        async createPoLine(line) {
            const remaining = this.remainingOf(line)
            const rec = this.dispatchRecord || {}
            let qty
            try {
                const { value } = await this.$prompt(
                    `${line.imbSku} — ${line.description || ''}${this.isOscarName(rec.customerName) ? '\nMarked for OSCAR (Oscar Mobile labels).' : ''}`,
                    'Create purchase order line',
                    { inputValue: String(remaining), inputPlaceholder: 'Quantity', inputPattern: /^[1-9]\d*$/, inputErrorMessage: 'Enter a whole number above 0', confirmButtonText: 'Create', cancelButtonText: 'Cancel' }
                )
                qty = Number(value)
            } catch (e) { return }
            await this.submitPo([this.poPayload(line, qty)])
        },
        async createPoForRemaining() {
            const rec = this.dispatchRecord || {}
            const lines = (rec.lineItems || []).filter(l => this.remainingOf(l) > 0 && String(l.imbSku || '').trim())
            const unmapped = (rec.lineItems || []).filter(l => this.remainingOf(l) > 0 && !String(l.imbSku || '').trim()).length
            if (!lines.length) { this.$message.info(unmapped ? 'The remaining lines have no iMobile SKU yet — map them first.' : 'Nothing remaining.'); return }
            const units = lines.reduce((t, l) => t + this.remainingOf(l), 0)
            try {
                await this.$confirm(
                    `Create ${lines.length} purchase order line${lines.length === 1 ? '' : 's'} (${units} units) for what is still owed on ${rec.invoiceNumber || 'this record'}?${this.isOscarName(rec.customerName) ? ' They will be marked for OSCAR.' : ''}${unmapped ? ` ${unmapped} line${unmapped === 1 ? '' : 's'} without an iMobile SKU will be left out.` : ''}`,
                    'Create PO for Remaining', { confirmButtonText: 'Create', cancelButtonText: 'Cancel', type: 'info' }
                )
            } catch (e) { return }
            await this.submitPo(lines.map(l => this.poPayload(l, this.remainingOf(l))))
        },
        // ── Rename the record title from the dialog header ────────────
        startTitleEdit() {
            this.titleEdit = { on: true, value: (this.dispatchRecord && this.dispatchRecord.invoiceNumber) || '', saving: false }
        },
        async saveTitleEdit() {
            if (this.titleEdit.saving || !this.dispatchRecord) return
            const title = this.titleEdit.value.trim()
            if (!title) { this.$message.warning('The title can\'t be empty.'); return }
            if (title === this.dispatchRecord.invoiceNumber) { this.titleEdit.on = false; return }
            this.titleEdit.saving = true
            try {
                const r = await renameInflowDispatchUpload(this.dispatchRecord._id, { invoiceNumber: title })
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.$set(this.dispatchRecord, 'invoiceNumber', r.invoiceNumber)
                // The list row is the same object when opened from the table,
                // but sync by id in case it isn't.
                const row = this.rows && this.rows.find && this.rows.find(x => x._id === this.dispatchRecord._id)
                if (row) this.$set(row, 'invoiceNumber', r.invoiceNumber)
                this.$message.success(`Renamed to ${r.invoiceNumber}`)
                this.titleEdit = { on: false, value: '', saving: false }
            } catch (e) {
                this.$message.error(this.msg(e, 'Failed to rename the record'))
                this.titleEdit.saving = false
            }
        },
        // ── Labels straight from the Dispatch tab (no batch yet) ──────
        // The label builders take a batch for its date and lines; the
        // builders get the order's label quantities dated today (remaining
        // while mid-dispatch, full ordered once the order is Dispatched).
        dispatchPseudoBatch() {
            const rec = this.dispatchRecord || {}
            return {
                batchNo: '',
                at: new Date(),
                lines: (rec.lineItems || [])
                    .map(li => ({ sku: li.sku, description: li.description, qty: this.labelQtyOf(li) }))
                    .filter(l => String(l.sku || '').trim() && l.qty > 0)
            }
        },
        dispatchLabelsFileName(suffix = '') {
            const clean = s => String(s || '').replace(/[^a-z0-9-]/gi, '').slice(0, 30)
            return `labels_${clean((this.dispatchRecord || {}).invoiceNumber)}_items${suffix}.pdf`
        },
        printDispatchLineLabel(line) {
            if (!String(line.sku || '').trim()) return
            const rec = this.dispatchRecord || {}
            if (this.isOscarName(rec.customerName)) {
                if (this.oscarPrefixMissing()) return
                this.showPdf(
                    () => buildOscarItemLabelsPdf({ record: rec, line }),
                    itemLabelFileName(rec, line),
                    `Labels — ${line.sku} · item ×2 + supplier card`
                )
                return
            }
            this.showPdf(
                () => buildItemLabelPdf({ record: rec, batch: { at: new Date() }, line }),
                itemLabelFileName(rec, line),
                `Label — ${line.sku}`
            )
        },
        printAllDispatchLabels() {
            const batch = this.dispatchPseudoBatch()
            if (!batch.lines.length) return
            const rec = this.dispatchRecord || {}
            this.showPdf(
                () => buildBatchLabelsPdf({ record: rec, batch }),
                this.dispatchLabelsFileName(),
                `Labels — ${rec.invoiceNumber} (${this.dispatchLabelUnits} labels)`
            )
        },
        printAllDispatchOscarBarcodes() {
            const batch = this.dispatchPseudoBatch()
            if (!batch.lines.length) return
            const rec = this.dispatchRecord || {}
            this.showPdf(
                () => buildOscarBarcodeLabelsPdf({ batch }),
                this.dispatchLabelsFileName('_barcodes'),
                `Barcode Labels — ${rec.invoiceNumber} (${this.dispatchLabelUnits * 2} labels)`
            )
        },
        printAllDispatchOscarCards() {
            const batch = this.dispatchPseudoBatch()
            if (!batch.lines.length) return
            if (this.oscarPrefixMissing()) return
            const rec = this.dispatchRecord || {}
            this.showPdf(
                () => buildOscarCardLabelsPdf({ record: rec, batch }),
                this.dispatchLabelsFileName('_cards'),
                `Supplier Cards — ${rec.invoiceNumber} (${this.dispatchLabelUnits} cards)`
            )
        },
        // Oscar records can't print labels without the return-code prefix.
        // Returns true when printing must stop.
        oscarPrefixMissing() {
            const rec = this.dispatchRecord || {}
            if (!this.isOscarName(rec.customerName)) return false
            this.saveReturnPrefix(false) // a code typed but not yet saved prints as typed
            if (String(rec.faultyCodePrefix || '').trim()) return false
            this.$message.warning('Enter the return code (bottom left) before printing Oscar Mobile labels.')
            this.$nextTick(() => this.$refs.returnPrefixInput && this.$refs.returnPrefixInput.focus())
            return true
        },
        // Saves the typed return-code prefix when it changed. The record is
        // updated at once (so a print right after uses it) and put back if
        // the save fails. Enter hands the cursor back to the scan box.
        async saveReturnPrefix(backToScan) {
            const rec = this.dispatchRecord
            if (!rec || !rec._id) return
            const value = String(this.returnPrefix.value || '').trim()
            const before = String(rec.faultyCodePrefix || '').trim()
            if (backToScan) this.$nextTick(() => this.$refs.scanInput && this.$refs.scanInput.focus())
            if (value === before) return
            if (/\s/.test(value)) {
                this.$message.warning('The return code can\'t have spaces.')
                return
            }
            this.$set(rec, 'faultyCodePrefix', value || null)
            this.returnPrefix.saving = true
            this.returnPrefix.saved = false
            try {
                const r = await setInflowDispatchReturnCode(rec._id, { faultyCodePrefix: value })
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.$set(rec, 'faultyCodePrefix', r.faultyCodePrefix || null)
                if (this.dispatchRecord === rec) {
                    this.returnPrefix.saved = true
                    clearTimeout(this.returnPrefixTimer)
                    this.returnPrefixTimer = setTimeout(() => { this.returnPrefix.saved = false }, 2500)
                }
            } catch (e) {
                this.$set(rec, 'faultyCodePrefix', before || null)
                if (this.dispatchRecord === rec) this.returnPrefix.value = before
                this.$message.error(this.msg(e, 'Failed to save the return code'))
            } finally {
                this.returnPrefix.saving = false
            }
        },
        openBatchEdit(batch) {
            const items = (this.dispatchRecord && this.dispatchRecord.lineItems) || []
            this.batchEditNo = batch.batchNo
            this.batchEditLines = (batch.lines || []).map(l => {
                const li = items[l.lineIndex]
                // Cap = ordered qty minus what OTHER batches/corrections have
                // dispatched on this line (i.e. this batch can grow into
                // whatever the line still has free, plus its own share).
                const maxQty = li && Number(li.quantity) > 0
                    ? Math.max(0, Number(li.quantity) - ((Number(li.dispatchedQty) || 0) - (Number(l.qty) || 0)))
                    : 9999
                return {
                    lineIndex: l.lineIndex,
                    imbSku: l.imbSku,
                    sku: l.sku,
                    description: l.description,
                    qty: Number(l.qty) || 0,
                    maxQty,
                    ordered: li ? Number(li.quantity) || 0 : 0,
                    // What every OTHER batch/correction has dispatched on this
                    // line — the live Dispatched/Remaining columns add the
                    // in-dialog qty on top of this.
                    otherQty: li ? Math.max(0, (Number(li.dispatchedQty) || 0) - (Number(l.qty) || 0)) : 0
                }
            })
            this.batchEditVisible = true
        },
        // Live projections for the edit dialog: what the line's dispatched /
        // remaining totals become if the current edit is saved.
        batchEditDispatched(row) {
            return row.otherQty + (Number(row.qty) || 0)
        },
        batchEditRemaining(row) {
            return Math.max(0, row.ordered - this.batchEditDispatched(row))
        },
        async saveBatchEdit() {
            if (!this.dispatchRecord || this.batchEditNo == null) return
            const lines = this.batchEditLines.map(l => ({ lineIndex: l.lineIndex, qty: Number(l.qty) || 0 }))
            this.batchEditSaving = true
            try {
                const r = await updateInflowDispatchBatch(this.dispatchRecord._id, this.batchEditNo, {
                    lines,
                    type: this.dispatchRecord.recordType === 'manual' ? 'manual' : undefined
                })
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.applyUpdatedRecord(r.record)
                this.$message.success(r.removed ? `Batch #${this.batchEditNo} removed` : `Batch #${this.batchEditNo} updated`)
                this.batchEditVisible = false
            } catch (e) {
                this.$message.error(this.msg(e, 'Failed to update batch'))
            } finally {
                this.batchEditSaving = false
            }
        },
        // ── PDF preview (packing list / remaining items) ─────────────
        openPackingList(record, batch) {
            const rec = { invoiceNumber: record.invoiceNumber, customerName: record.customerName, recordType: record.recordType }
            this.showPdf(
                () => buildPackingListPdf({ record: rec, batch }),
                packingListFileName(rec, batch),
                `Packing List — ${record.invoiceNumber} · Batch #${batch.batchNo}`
            )
        },
        // Everything still to dispatch on the open record, for the bench.
        openRemainingList() {
            const record = this.dispatchRecord
            if (!record) return
            const lines = (record.lineItems || [])
                .map(li => {
                    const ordered = Number(li.quantity) || 0
                    const dispatched = Math.min(Number(li.dispatchedQty) || 0, ordered)
                    return {
                        imbSku: li.imbSku || '',
                        sku: li.sku || '',
                        description: li.description || '',
                        ordered,
                        dispatched,
                        remaining: ordered - dispatched
                    }
                })
                .filter(l => l.remaining > 0)
            if (!lines.length) { this.$message.info('Nothing remaining — every line is fulfilled.'); return }
            const rec = { invoiceNumber: record.invoiceNumber, customerName: record.customerName }
            this.showPdf(
                () => buildRemainingListPdf({ record: rec, lines }),
                remainingListFileName(rec),
                `Remaining Items — ${record.invoiceNumber}`
            )
        },
        showPdf(build, fileName, title) {
            this.cleanupPack()
            this.packBuild = build
            this.packFileName = fileName
            this.packUrl = build().output('bloburl') + '#toolbar=0'
            this.packTitle = title
            this.packVisible = true
        },
        printPackingList() {
            if (!this.packBuild) return
            const doc = this.packBuild()
            doc.autoPrint()
            const url = doc.output('bloburl')
            const w = window.open(url)
            if (!w) this.$message.warning('Pop-up blocked — use Download instead.')
        },
        downloadPackingList() {
            if (!this.packBuild) return
            this.packBuild().save(this.packFileName)
        },
        cleanupPack() {
            if (this.packUrl) {
                try { URL.revokeObjectURL(this.packUrl.replace('#toolbar=0', '')) } catch (e) { /* ignore */ }
            }
            this.packUrl = ''
        },
        // ── Customers / suppliers for the pickers ──
        async loadCustomers() {
            try {
                const r = await getInflowFilters()
                if (r && r.success !== false) {
                    this.customerOptions = r.customers || []
                    this.vendorOptions = r.vendorOptions || r.vendors || []
                    this.defaultVendor = r.defaultVendor || ''
                    this.customerVendors = r.customerVendors || {}
                }
            } catch (e) { /* non-fatal — pickers just stay empty */ }
        },
        // ── New Order (2026-12-30) ──
        // A dispatch record is made from its sales order: this opens Sales
        // Orders' New Order.
        newOrder() {
            this.$router.push({ path: '/inflow/salesOrders', query: { new: '1' } })
        },
        // ── An old record without an order: make its order ──
        openOrderFrom(row) {
            const customerName = row.customerName || ''
            this.orderFrom = {
                visible: true, saving: false, record: row, customNumber: String(row.invoiceNumber || '').trim().slice(0, 60), customerName,
                vendor: this.vendorFor(customerName)
            }
            this.orderFromAutoVendor = this.orderFrom.vendor
        },
        // the customer's default vendor, else the general default
        vendorFor(customerName) {
            const key = String(customerName || '').trim().toLowerCase()
            return (key && (this.customerVendors || {})[key]) || this.defaultVendor || ''
        },
        // a supplier picked by hand stays; the one filled in follows the customer
        onOrderFromCustomer() {
            const f = this.orderFrom
            if (String(f.vendor || '').trim() && f.vendor !== this.orderFromAutoVendor) return
            f.vendor = this.orderFromAutoVendor = this.vendorFor(f.customerName)
        },
        async submitOrderFrom() {
            const f = this.orderFrom
            if (!f.record || f.saving) return
            f.saving = true
            try {
                const r = await createInflowOrderFromDispatch(f.record._id, {
                    // '' = no custom number (left out, the record's title is used)
                    customNumber: String(f.customNumber || '').replace(/\s+/g, ' ').trim(),
                    customerName: String(f.customerName || '').trim(),
                    vendor: String(f.vendor || '').trim()
                })
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.$message({
                    type: 'success', duration: 7000, showClose: true,
                    message: `Order ${r.invoiceNumber} created (${r.lines} line${r.lines === 1 ? '' : 's'}, no prices yet)` +
                        (r.customNumber ? ` — custom number ${r.customNumber}` : '') +
                        '. Fill in its prices on Sales Orders.'
                })
                f.visible = false
                this.load()
            } catch (e) {
                // a refused save is reported by the request layer
                if (!(e && (e.isAxiosError || typeof e === 'string'))) this.$message.error(this.msg(e, 'Failed to create the sales order'))
            } finally {
                f.saving = false
            }
        },
        // ── Link a manual record to a real sales order ────────────────
        openLink(row) {
            this.linkRecord = row
            this.linkSearch = row.invoiceNumber || ''
            this.linkResults = []
            this.linkVisible = true
            this.searchLinkOrders()
        },
        async searchLinkOrders() {
            this.linkLoading = true
            try {
                const r = await getInflowOrders({ page: 1, pageSize: 10, search: this.linkSearch.trim() })
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.linkResults = r.rows || []
            } catch (e) {
                this.$message.error(this.msg(e, 'Failed to search sales orders'))
            } finally {
                this.linkLoading = false
            }
        },
        async doLink(order) {
            if (!this.linkRecord) return
            this.linkSavingId = order._id
            try {
                const r = await linkInflowDispatchUpload(this.linkRecord._id, { orderId: order._id })
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.$message.success(`Linked to ${r.orderInvoiceNumber}`)
                // Reflect the relationship on the live row — no reload needed.
                // The order's customer is adopted server-side; mirror it here.
                this.$set(this.linkRecord, 'linkedOrderId', order._id)
                this.$set(this.linkRecord, 'linkedInvoiceNumber', r.orderInvoiceNumber)
                this.$set(this.linkRecord, 'customerName', r.customerName || null)
                this.linkVisible = false
            } catch (e) {
                this.$message.error(this.msg(e, 'Failed to link'))
            } finally {
                this.linkSavingId = null
            }
        },
        // Customer link (select in the link dialog) — saves on change;
        // clearing the select unlinks the customer.
        async setCustomer(name) {
            if (!this.linkRecord) return
            // Picking Oscar Mobile needs the return-code prefix too (labels
            // print SS-<prefix>-<barcode>); ask for it when missing.
            const extra = {}
            if (this.isOscarName(name) && !String(this.linkRecord.faultyCodePrefix || '').trim()) {
                try {
                    const { value } = await this.$prompt(
                        'Oscar Mobile labels print a return code SS-<prefix>-<barcode>. Enter the prefix for this record.',
                        'Faulty code prefix',
                        { inputPlaceholder: 'e.g. 310826', inputPattern: /\S/, inputErrorMessage: 'Prefix is required' }
                    )
                    extra.faultyCodePrefix = String(value).trim()
                } catch (e) {
                    return // cancelled — leave the customer unchanged
                }
            }
            this.customerSaving = true
            try {
                const r = await setInflowDispatchCustomer(this.linkRecord._id, { customerName: name || null, ...extra })
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.$set(this.linkRecord, 'customerName', r.customerName)
                if (extra.faultyCodePrefix) this.$set(this.linkRecord, 'faultyCodePrefix', extra.faultyCodePrefix)
                this.$message.success(r.customerName ? `Customer set to ${r.customerName}` : 'Customer unlinked')
            } catch (e) {
                this.$message.error(this.msg(e, 'Failed to link customer'))
            } finally {
                this.customerSaving = false
            }
        },
        async doUnlink() {
            if (!this.linkRecord) return
            this.linkSavingId = 'unlink'
            try {
                const r = await linkInflowDispatchUpload(this.linkRecord._id, { orderId: null })
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.$message.success('Unlinked')
                this.$set(this.linkRecord, 'linkedOrderId', null)
                this.$set(this.linkRecord, 'linkedInvoiceNumber', null)
            } catch (e) {
                this.$message.error(this.msg(e, 'Failed to unlink'))
            } finally {
                this.linkSavingId = null
            }
        },
        deleteUpload(row) {
            this.$confirm(`Delete the manual dispatch record "${row.invoiceNumber}"?`, 'Delete record', {
                type: 'warning', confirmButtonText: 'Delete', cancelButtonText: 'Cancel'
            }).then(async () => {
                try {
                    const r = await deleteInflowDispatchUpload(row._id)
                    if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                    this.$message.success('Record deleted')
                    this.load()
                } catch (e) {
                    this.$message.error(this.msg(e, 'Failed to delete record'))
                }
            }).catch(() => {})
        },
        // ── Close / reopen ───────────────────────────────────────────
        // Close = the undispatched rest is left as it is: the record reads
        // "Closed", leaves the open list and Owing Stocks, and takes no more
        // dispatch until reopened. The row stays in view (with Reopen) until
        // the next refresh.
        closeDispatch(row) {
            const left = Math.max(0, (Number(row.orderedQty) || 0) - (Number(row.dispatchedQty) || 0))
            this.$prompt(
                `Close "${row.invoiceNumber}" with ${left} unit${left === 1 ? '' : 's'} not dispatched? It leaves the open list and Owing Stocks, and takes no more dispatch until it is reopened.`,
                'Close Order Dispatch',
                { type: 'warning', confirmButtonText: 'Close Dispatch', cancelButtonText: 'Cancel', inputPlaceholder: 'Reason (optional)' }
            ).then(async ({ value }) => {
                try {
                    const r = await closeInflowDispatch(row._id, value || '')
                    if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                    this.$set(row, 'closed', r.closed)
                    this.$set(row, 'dispatchStatus', 'closed')
                    if (this.dispatchRecord === row) this.batchQty = {}
                    this.$message.success(`${row.invoiceNumber} closed`)
                } catch (e) {
                    this.$message.error(this.msg(e, 'Failed to close the dispatch'))
                }
            }).catch(() => {})
        },
        reopenDispatch(row) {
            this.$confirm(
                `Reopen "${row.invoiceNumber}"? It goes back to the open list and Owing Stocks, and can be dispatched again.`,
                'Reopen Order Dispatch',
                { type: 'info', confirmButtonText: 'Reopen', cancelButtonText: 'Cancel' }
            ).then(async () => {
                try {
                    const r = await reopenInflowDispatch(row._id)
                    if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                    this.$delete(row, 'closed')
                    this.$set(row, 'dispatchStatus', r.dispatchStatus)
                    this.$message.success(`${row.invoiceNumber} reopened`)
                } catch (e) {
                    this.$message.error(this.msg(e, 'Failed to reopen the dispatch'))
                }
            }).catch(() => {})
        },
        closedText(r) {
            const c = (r && r.closed) || {}
            let t = 'Closed'
            if (c.at) t += ` ${this.dateTimeStr(c.at)}`
            if (c.by) t += ` by ${c.by}`
            if (c.note) t += ` — ${c.note}`
            return t
        },
        dispatchTag(s) { return { pending: 'danger', partial: 'warning', dispatched: 'success', closed: 'info' }[s] || 'info' },
        dispatchLabel(s) { return { pending: 'Pending', partial: 'Partial', dispatched: 'Dispatched', closed: 'Closed' }[s] || s },
        dateStr(o) {
            if (o && o.invoiceDateRaw) return o.invoiceDateRaw
            if (o && o.invoiceDate) { const d = new Date(o.invoiceDate); if (!isNaN(d)) return d.toLocaleDateString('en-AU') }
            return '—'
        },
        dateTimeStr(v) {
            if (!v) return '—'
            const d = new Date(v)
            return isNaN(d) ? '—' : d.toLocaleString('en-AU', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
        },
        msg(e, fallback) { return (e.response && e.response.data && e.response.data.message) || e.message || fallback }
    }
}
</script>

<style lang="scss" scoped>
.od-embedded { padding: 0; }
.od-embed-loading { height: 120px; }
.inflow-dispatch { padding: 12px 16px; }
.od-filters { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 10px; }
.f-search { width: 260px; }
.f-customer { width: 200px; }
.f-status { width: 210px; }
.od-spacer { flex: 1; }
.od-meta { font-size: 12px; color: #909399; margin-right: 6px; white-space: nowrap; }
.od-pager { margin-top: 10px; text-align: right; }
.od-inv { line-height: 1.3; font-weight: 600; }
.od-inv-link { font-weight: 600; font-size: inherit; }
.od-vendor { font-size: 11px; color: #909399; line-height: 1.3; margin-top: 1px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.od-dim { color: #C0C4CC; }
.od-done { color: #67C23A; font-weight: 600; }
.od-del { color: #F56C6C; }
.od-close-btn { color: #909399; }
.od-close-btn:hover { color: #F56C6C; }
.od-closed-alert { margin-bottom: 12px; }
.od-closed-body { display: flex; align-items: center; gap: 12px; margin-top: 2px; }
.od-dlg-title { display: flex; align-items: center; gap: 8px; font-size: 15px; font-weight: 600; color: #303133; }
.od-title-edit-btn { padding: 2px; color: #c0c4cc; }
.od-title-edit-btn:hover { color: #409EFF; }
.od-title-input { width: 240px; font-weight: 400; }
.od-rc { float: left; display: flex; align-items: center; gap: 4px; height: 32px; font-size: 13px; color: #606266; }
.od-rc-label { margin-right: 4px; color: #303133; font-weight: 600; }
.od-rc-fix { font-family: Menlo, Consolas, monospace; color: #909399; }
.od-rc-input { width: 120px; }
.od-rc-input.is-missing ::v-deep .el-input__inner { border-color: #e6a23c; background: #fdf6ec; }
.od-rc-state { margin-left: 4px; color: #909399; }
.od-rc-ok { color: #67c23a; }
.od-title-save { padding: 2px; color: #67C23A; }
.od-title-cancel { padding: 2px; color: #909399; }
.od-dlg-progress { font-size: 12px; font-weight: normal; color: #909399; }
.od-scan-row { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; }
.od-line-filter { display: flex; align-items: center; margin-bottom: 8px; }
.od-scan-input { flex: 1; max-width: 460px; }
.od-pick-tag { margin-left: 4px; }
.od-bd-extras { margin-top: 10px; font-size: 13px; color: #606266; line-height: 1.8; }
.od-bd-extra { display: inline-block; margin-left: 10px; padding: 0 8px; background: #fdf6ec; border-radius: 3px; color: #8a5a00; }
.od-batch-units { font-size: 13px; color: #606266; margin-right: 4px; white-space: nowrap; }
.od-batch-qty { width: 110px; }
.od-tab-count { color: #909399; font-weight: normal; }
.od-dlg-body ::v-deep .od-line-full td { background: #f0f9eb; }
.od-dlg-body ::v-deep .od-line-partial td { background: #fdf6ec; }
.od-dlg-body ::v-deep .od-line-in-batch td:first-child { box-shadow: inset 3px 0 0 #409EFF; }
.od-pack-wrap { height: 70vh; background: #f2f3f5; }
.od-pack-frame { width: 100%; height: 100%; border: none; display: block; }
.od-up-hint { font-size: 13px; color: #606266; line-height: 1.6; margin-bottom: 12px; }
.od-up-form ::v-deep .el-form-item__label { white-space: nowrap; }
.od-of-hint { font-size: 12px; color: #909399; line-height: 1.4; margin-top: 2px; }
.od-of-auto { font-weight: 600; color: #303133; }
/* the linked order's custom number, after its number */
.od-cust-no { color: #606266; }
// Batch detail dialog header line.
.od-bd-meta { font-size: 13px; color: #606266; margin-bottom: 10px; b { color: #303133; } }
.od-link-search { display: flex; gap: 8px; margin-bottom: 10px; }
.od-track-cell { display: flex; align-items: center; gap: 4px; }
.od-track-cell .el-input { flex: 1; }
.od-track-save { color: #67C23A; padding: 0 2px; font-size: 15px; }
.od-sku-cell { display: flex; align-items: center; gap: 6px; }
.od-sku-cell .el-autocomplete { flex: 1; }
.od-sku-pending ::v-deep .el-input__inner { border-color: #E6A23C; }
.od-sku-save { color: #67C23A; padding: 0 2px; font-size: 16px; }
.od-linked { color: #409EFF; font-size: 12px; }
.od-link-current { margin-bottom: 10px; }
.od-link-customer { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }
.od-link-label { font-size: 13px; color: #606266; white-space: nowrap; }
.od-unlink-btn { margin-left: 10px; padding: 0; color: #F56C6C; }
</style>

<style>
/* Zoho product suggestion popup for the Map Barcode dialog — unscoped
   because Element UI teleports the dropdown outside the component root. */
.od-sku-suggestions { min-width: 480px !important; width: auto !important; }
.od-sku-suggestions li { line-height: normal !important; padding: 6px 14px !important; }
.od-sku-suggestions .sku-suggestion { display: flex; align-items: center; gap: 10px; padding: 4px 0; }
.od-sku-suggestions .sku-suggestion-img {
    width: 32px; height: 32px; object-fit: cover; border-radius: 4px;
    flex-shrink: 0; background: #f5f7fa;
}
.od-sku-suggestions .sku-suggestion-img-placeholder {
    display: flex; align-items: center; justify-content: center;
    color: #c0c4cc; font-size: 14px;
}
.od-sku-suggestions .sku-suggestion-info { min-width: 0; line-height: 1.4; }
.od-sku-suggestions .sku-suggestion-name {
    font-weight: 500; font-size: 13px;
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.od-sku-suggestions .sku-suggestion-sku { color: #909399; font-size: 12px; }
/* the purchase order lines under a dispatch line's Remaining figure (2026-10-14) */
.od-po { display: inline-block; margin-top: 3px; font-size: 11px; line-height: 16px; padding: 0 6px; border-radius: 8px; cursor: pointer; white-space: nowrap; color: #606266; background: #f4f4f5; }
.od-po:hover { filter: brightness(.95); }
.od-po-pending, .od-po-toConfirm, .od-po-shortage { color: #e6a23c; background: #fdf6ec; }
.od-po-ordered { color: #409eff; background: #ecf5ff; }
.od-po-shipped { color: #8e44ad; background: #f5eefa; }
.od-po-received { color: #67c23a; background: #f0f9eb; }
.od-po-cancelled { color: #909399; background: #f4f4f5; text-decoration: line-through; }
.od-po-static { margin-top: 0; cursor: default; }
.od-po-static:hover { filter: none; }
.od-pod { min-height: 120px; font-size: 13px; color: #303133; }
.od-pod-sub { color: #909399; font-size: 12px; }
.od-pod-link { color: #409eff; }
.od-pod-block { margin-top: 12px; }
.od-pod-label { margin-bottom: 4px; font-size: 12px; color: #909399; }
.od-pod-photo { width: 64px; height: 64px; margin-right: 6px; border-radius: 4px; }
.od-pod-hist { display: flex; flex-wrap: wrap; gap: 0 8px; padding: 2px 0; font-size: 12px; line-height: 18px; }
.od-pod-when { color: #909399; white-space: nowrap; }
</style>
