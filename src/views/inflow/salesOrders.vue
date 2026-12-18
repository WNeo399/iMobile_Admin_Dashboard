<template>
    <div class="inflow-orders app-container">
        <div class="io-filters">
            <el-input v-model="query.search" size="small" clearable class="f-search"
                placeholder="Search invoice / customer / vendor…" prefix-icon="el-icon-search"
                @keyup.enter.native="reload" @clear="reload" />
            <el-select v-model="query.customer" size="small" clearable filterable placeholder="Customer" class="f-sel-w" @change="reload">
                <el-option v-for="c in filters.customers" :key="c" :label="c" :value="c" />
            </el-select>
            <el-select v-model="query.vendor" size="small" clearable filterable placeholder="Vendor" class="f-sel-w" @change="reload">
                <el-option v-for="v in filters.vendors" :key="v" :label="v" :value="v" />
            </el-select>
            <el-select v-model="query.status" size="small" clearable placeholder="Status" class="f-sel" @change="reload">
                <el-option label="Unpaid" value="unpaid" />
                <el-option label="Partial" value="partial" />
                <el-option label="Paid" value="paid" />
                <el-option label="Credit note" value="credit" />
            </el-select>
            <el-date-picker v-model="dateRange" size="small" type="daterange" value-format="yyyy-MM-dd"
                start-placeholder="From" end-placeholder="To" class="f-date" @change="onDateRange" />
            <span class="io-spacer" />
            <span class="io-meta">{{ total.toLocaleString() }} orders</span>
            <el-button size="small" @click="resetFilters">Reset</el-button>
            <el-button size="small" type="primary" icon="el-icon-search" @click="reload">Search</el-button>
            <el-button v-hasPermi="['inflow:order:create']" size="small" type="primary" plain
                icon="el-icon-plus" @click="openCreateOrder">New Order</el-button>
        </div>

        <el-table v-loading="loading" :data="rows" border size="mini" height="calc(100vh - 210px)" @sort-change="onSort">
            <el-table-column prop="invoiceNumber" label="Invoice #" min-width="200" sortable="custom">
                <template slot-scope="s">
                    <div class="io-inv">
                        <el-link type="primary" :underline="false" @click="openDetail(s.row)">{{ s.row.invoiceNumber }}</el-link>
                        <el-tag v-if="s.row.isCreditNote" size="mini" type="info" class="io-cn">CN</el-tag>
                    </div>
                    <div v-if="s.row.vendor" class="io-vendor" :title="s.row.vendor">{{ s.row.vendor }}</div>
                </template>
            </el-table-column>
            <el-table-column prop="customerName" label="Customer" min-width="180" sortable="custom" show-overflow-tooltip>
                <template slot-scope="s">{{ s.row.customerName || '—' }}</template>
            </el-table-column>
            <el-table-column prop="invoiceDate" label="Date" width="110" sortable="custom">
                <template slot-scope="s">{{ dateStr(s.row) }}</template>
            </el-table-column>
            <el-table-column prop="lineItemCount" label="Items" width="80" align="right">
                <template slot-scope="s">{{ s.row.lineItemCount == null ? '—' : s.row.lineItemCount }}</template>
            </el-table-column>
            <el-table-column prop="totalAmount" label="Total" width="120" align="right" sortable="custom">
                <template slot-scope="s"><span :class="{ neg: s.row.totalAmount < 0 }">{{ money(s.row.totalAmount) }}</span></template>
            </el-table-column>
            <el-table-column prop="paidAmount" label="Paid" width="110" align="right" sortable="custom">
                <template slot-scope="s">{{ money(s.row.paidAmount) }}</template>
            </el-table-column>
            <el-table-column prop="balance" label="Balance" width="120" align="right" sortable="custom">
                <template slot-scope="s"><span :class="{ neg: s.row.balance < 0, owing: s.row.balance > 0 }">{{ money(s.row.balance) }}</span></template>
            </el-table-column>
            <el-table-column prop="status" label="Status" width="100" align="center">
                <template slot-scope="s"><el-tag size="mini" :type="statusTag(s.row.status)">{{ statusLabel(s.row.status) }}</el-tag></template>
            </el-table-column>
            <!-- The list rows already carry the linked dispatch record's
                 progress; clicking the tag opens the batches. -->
            <el-table-column label="Dispatch" width="110" align="center">
                <template slot-scope="s">
                    <el-tooltip v-if="s.row.dispatchLinked" placement="top"
                        :content="(s.row.dispatchDispatchedQty || 0) + ' / ' + (s.row.dispatchOrderedQty || 0) + ' units dispatched'">
                        <el-tag size="mini" class="io-disp-tag" :type="dispatchTag(s.row.dispatchStatus)"
                            @click.native="openDispatchStatus(s.row)">{{ dispatchLabel(s.row.dispatchStatus) }}</el-tag>
                    </el-tooltip>
                    <!-- No record yet: the column doubles as the way to
                         start one. Credit notes have nothing to dispatch,
                         so they get a dash instead. -->
                    <el-button v-else-if="s.row.status !== 'credit'" size="mini" type="text" icon="el-icon-plus"
                        class="io-disp-create" @click="openDispatchStatus(s.row)">Create</el-button>
                    <span v-else class="io-count">—</span>
                </template>
            </el-table-column>
            <el-table-column label="" width="110" align="center">
                <template slot-scope="s">
                    <!-- One action per line, stacked and centred. Dispatch
                         actions live in the Dispatch column, not here. -->
                    <div class="io-actions">
                        <el-button size="mini" type="text" icon="el-icon-view" @click="openDetail(s.row)">View Detail</el-button>
                        <!-- Hidden when it would open empty (e.g. a linked credit
                             note, or a user without the payment permission). -->
                        <el-dropdown v-if="hasRowMenu(s.row)" trigger="click" @command="(cmd) => cmd()">
                            <el-button size="mini" type="text" icon="el-icon-more" class="io-more-btn" />
                            <el-dropdown-menu slot="dropdown">
                                <el-dropdown-item v-if="s.row.status !== 'credit' && s.row.balance > 0"
                                    v-hasPermi="['inflow:order:payment']"
                                    :command="() => openApplyCredit(s.row)" icon="el-icon-wallet">
                                    Apply Credit
                                </el-dropdown-item>
                                <el-dropdown-item v-if="s.row.status !== 'credit'"
                                    v-hasPermi="['inflow:order:payment']"
                                    :command="() => openPayment(s.row)" icon="el-icon-money">
                                    Record Payment
                                </el-dropdown-item>
                            </el-dropdown-menu>
                        </el-dropdown>
                    </div>
                </template>
            </el-table-column>
        </el-table>

        <div class="io-pager">
            <el-pagination background layout="total, sizes, prev, pager, next, jumper"
                :total="total" :page-size="query.pageSize" :page-sizes="[25, 50, 100, 200]"
                :current-page="query.page" @current-change="onPage" @size-change="onSize" />
        </div>

        <!-- Detail dialog -->
        <el-dialog :visible.sync="detailVisible" width="740px" top="6vh">
            <template slot="title">
                <span class="el-dialog__title">{{ detail ? detail.invoiceNumber : 'Order' }}</span>
                <el-button v-if="detail" v-hasPermi="['inflow:order:create']" type="text" size="mini"
                    icon="el-icon-edit" class="io-inv-edit" :loading="invRenaming"
                    @click="editInvoiceNumber" />
            </template>
            <div v-loading="detailLoading">
                <template v-if="detail">
                    <el-descriptions :column="2" size="small" border class="io-desc">
                        <el-descriptions-item label="Customer">{{ detail.customerName || '—' }}</el-descriptions-item>
                        <el-descriptions-item label="Vendor">{{ detail.vendor || '—' }}</el-descriptions-item>
                        <el-descriptions-item label="Invoice date">{{ dateStr(detail) }}</el-descriptions-item>
                        <el-descriptions-item label="Status"><el-tag size="mini" :type="statusTag(detail.status)">{{ statusLabel(detail.status) }}</el-tag></el-descriptions-item>
                        <el-descriptions-item label="Subtotal">{{ money(detail.subtotal) }}</el-descriptions-item>
                        <el-descriptions-item label="Tax">{{ money(detail.tax) }}</el-descriptions-item>
                        <el-descriptions-item label="Total"><b :class="{ neg: detail.totalAmount < 0 }">{{ money(detail.totalAmount) }}</b></el-descriptions-item>
                        <el-descriptions-item label="Paid / Balance">{{ money(detail.paidAmount) }} / <b :class="{ owing: detail.balance > 0 }">{{ money(detail.balance) }}</b></el-descriptions-item>
                        <el-descriptions-item label="Dispatch" :span="2">
                            <template v-if="detail.dispatchLinked">
                                <el-tag size="mini" class="io-disp-tag" :type="dispatchTag(detail.dispatchStatus)"
                                    @click.native="openDispatchStatus(detail)">{{ dispatchLabel(detail.dispatchStatus) }}</el-tag>
                                <span class="io-count io-disp-units">
                                    {{ detail.dispatchDispatchedQty || 0 }} / {{ detail.dispatchOrderedQty || 0 }} units dispatched
                                </span>
                            </template>
                            <!-- A credit note has nothing to dispatch. -->
                            <span v-else-if="detail.status === 'credit'" class="io-count">—</span>
                            <span v-else class="io-count">Not linked to a dispatch record</span>
                        </el-descriptions-item>
                    </el-descriptions>

                    <div class="io-sub">Line items <span v-if="detail.lineItems && detail.lineItems.length" class="io-count">({{ detail.lineItems.length }})</span>
                        <!-- an unpaid order's line prices can be changed (2026-12-18) -->
                        <el-button v-if="canEditPrices" v-hasPermi="['inflow:order:create']" type="text" size="mini"
                            icon="el-icon-edit" class="io-price-btn" @click="openPriceEdit">Edit prices</el-button>
                    </div>
                    <el-table :data="pagedLineItems" size="mini" border>
                        <el-table-column label="Item" min-width="260">
                            <template slot-scope="s">
                                <div class="io-li-desc">{{ s.row.description }}</div>
                                <div v-if="s.row.sku" class="io-li-sku">SKU: {{ s.row.sku }}</div>
                            </template>
                        </el-table-column>
                        <!-- Qty and dispatched share a column: "3 / 5" is
                             dispatched over ordered, matched per line from
                             the linked dispatch record. Batch-level detail
                             lives behind the dispatch tag above. -->
                        <el-table-column :label="detail.dispatchLinked ? 'Disp. / Qty' : 'Qty'" width="96" align="right">
                            <template slot-scope="s">
                                <template v-if="detail.dispatchLinked">
                                    <span :class="Number(s.row.dispatchedQty) > 0 ? 'io-disp-done' : 'io-count'">{{ Number(s.row.dispatchedQty) || 0 }}</span>
                                    <span class="io-count"> / {{ s.row.quantity }}</span>
                                </template>
                                <template v-else>{{ s.row.quantity }}</template>
                            </template>
                        </el-table-column>
                        <el-table-column v-if="detail.dispatchLinked" label="Remaining" width="92" align="right">
                            <template slot-scope="s">
                                <span :class="lineRemaining(s.row) > 0 ? 'io-disp-rem' : 'io-count'">
                                    {{ lineRemaining(s.row) }}
                                </span>
                            </template>
                        </el-table-column>
                        <el-table-column label="Unit price" width="110" align="right"><template slot-scope="s">{{ money(s.row.unitPrice) }}</template></el-table-column>
                        <el-table-column label="Subtotal" width="120" align="right"><template slot-scope="s">{{ money(s.row.subTotal) }}</template></el-table-column>
                    </el-table>
                    <el-pagination v-if="detail.lineItems && detail.lineItems.length > liPageSize"
                        small background layout="total, prev, pager, next"
                        :total="detail.lineItems.length" :page-size="liPageSize" :current-page="liPage"
                        @current-change="p => liPage = p" class="io-li-pager" />

                    <div class="io-sub">Payments <span v-if="detail.payments && detail.payments.length" class="io-count">({{ detail.payments.length }})</span></div>
                    <el-table v-if="detail.payments && detail.payments.length" :data="detail.payments" size="mini" border>
                        <el-table-column label="Date" width="130"><template slot-scope="s">{{ dateOnly(s.row.date) }}</template></el-table-column>
                        <el-table-column label="Amount" width="130" align="right"><template slot-scope="s">{{ money(s.row.amount) }}</template></el-table-column>
                        <el-table-column label="Note" min-width="200" show-overflow-tooltip>
                            <template slot-scope="s">
                                <el-tag v-if="s.row.method === 'credit'" size="mini" type="warning" effect="plain">Credit · {{ s.row.creditNoteNumber }}</el-tag>
                                <span v-else>{{ s.row.note }}</span>
                            </template>
                        </el-table-column>
                        <el-table-column label="" width="50" align="center">
                            <template slot-scope="s">
                                <el-button v-hasPermi="['inflow:order:payment']" size="mini" type="text" class="io-del" icon="el-icon-delete" @click="deletePayment(s.row)" />
                            </template>
                        </el-table-column>
                    </el-table>
                    <div v-else class="io-empty">No payments recorded.</div>
                </template>
            </div>
            <span slot="footer">
                <!-- Dispatch / credit / payment actions live in the table's
                     ··· menu; the dialog stays a read-only view. -->
                <!-- no InFlow PDF (hand-entered order): one is drawn from the order -->
                <el-button v-if="detail" size="small" icon="el-icon-document" :loading="pdfBuilding" @click="openPdf(detail)">View Invoice</el-button>
                <el-button size="small" @click="detailVisible = false">Close</el-button>
            </span>
        </el-dialog>

        <!-- Edit prices: the line prices of an unpaid order (2026-12-18).
             Enter moves to the next price; changed lines are amber. -->
        <el-dialog :title="'Edit prices — ' + (detail ? detail.invoiceNumber : '')" :visible.sync="priceVisible"
            width="860px" top="6vh" append-to-body :close-on-click-modal="false">
            <div v-if="detail">
                <el-alert v-if="detail.invoicePdfUrl" type="warning" :closable="false" show-icon class="io-price-alert"
                    title="This order came from InFlow. Its InFlow invoice PDF keeps the old prices, and if InFlow sends the order again, its own prices come back — change them in InFlow too." />
                <el-table :data="priceRows" size="mini" border :max-height="440" :row-class-name="priceRowClass">
                    <el-table-column label="#" width="44" align="center"><template slot-scope="s">{{ s.row.index + 1 }}</template></el-table-column>
                    <el-table-column label="Item" min-width="280">
                        <template slot-scope="s">
                            <div class="io-li-desc">{{ s.row.description }}</div>
                            <div v-if="s.row.sku" class="io-li-sku">SKU: {{ s.row.sku }}</div>
                        </template>
                    </el-table-column>
                    <el-table-column label="Qty" width="64" align="right" prop="quantity" />
                    <el-table-column label="Unit price" width="150" align="right">
                        <template slot-scope="s">
                            <el-input v-model="s.row.price" size="mini" class="io-price-input" :class="{ 'io-price-bad': priceBad(s.row) }"
                                @focus="$event.target.select()" @keyup.enter.native="priceNext(s.$index)">
                                <template slot="prepend">$</template>
                            </el-input>
                            <div v-if="priceChangedRow(s.row)" class="io-price-was">was {{ money(s.row.from) }}</div>
                        </template>
                    </el-table-column>
                    <el-table-column label="Subtotal" width="120" align="right"><template slot-scope="s">{{ money(priceSub(s.row)) }}</template></el-table-column>
                </el-table>
                <div class="io-price-foot">
                    <el-checkbox v-model="priceIncludeTax">Include GST (10%)</el-checkbox>
                    <div class="io-price-sum">
                        <span>Subtotal {{ money(detail.subtotal) }} → <b>{{ money(priceSubtotal) }}</b></span>
                        <span>GST {{ money(detail.tax) }} → <b>{{ money(priceTax) }}</b></span>
                        <span>Total {{ money(detail.totalAmount) }} → <b>{{ money(priceTotal) }}</b></span>
                    </div>
                </div>
            </div>
            <span slot="footer">
                <span class="io-count io-price-note">{{ priceChangedCount }} line{{ priceChangedCount === 1 ? '' : 's' }} changed</span>
                <el-button size="small" @click="priceVisible = false">Cancel</el-button>
                <el-button size="small" type="primary" :loading="priceSaving" :disabled="!priceCanSave" @click="savePrices">Save prices</el-button>
            </span>
        </el-dialog>

        <!-- Record Payment dialog (cash only) -->
        <el-dialog title="Record Payment" :visible.sync="payVisible" width="440px">
            <div v-if="payOrder" class="io-payinfo">
                {{ payOrder.invoiceNumber }} · balance <b :class="{ owing: (payOrder.balance) > 0 }">{{ money(payOrder.balance) }}</b>
            </div>
            <el-form label-width="90px" size="small">
                <el-form-item label="Amount">
                    <el-input-number v-model="payForm.amount" :precision="2" :step="100" :min="0" :max="payOrder && payOrder.balance > 0 ? round2(payOrder.balance) : undefined" :controls="false" style="width:100%" placeholder="0.00" />
                    <el-button v-if="payOrder && payOrder.balance > 0" type="text" size="mini" @click="payForm.amount = round2(payOrder.balance)">Pay full balance</el-button>
                </el-form-item>
                <el-form-item label="Date">
                    <el-date-picker v-model="payForm.date" type="date" value-format="yyyy-MM-dd" style="width:100%" />
                </el-form-item>
                <el-form-item label="Note">
                    <el-input v-model="payForm.note" type="textarea" :rows="2" resize="none" placeholder="Optional" />
                </el-form-item>
            </el-form>
            <span slot="footer">
                <el-button size="small" @click="payVisible = false">Cancel</el-button>
                <el-button type="primary" size="small" :loading="paying" @click="submitPayment">Record</el-button>
            </span>
        </el-dialog>

        <!-- Apply Credit dialog -->
        <el-dialog title="Apply Credit" :visible.sync="creditVisible" width="860px" top="6vh">
            <div v-if="creditOrder" class="io-payinfo">
                {{ creditOrder.invoiceNumber }} · balance <b :class="{ owing: creditOrder.balance > 0 }">{{ money(creditOrder.balance) }}</b>
            </div>
            <el-form :inline="true" label-width="120px" size="small">
                <el-form-item label="Applied on Date">
                    <el-date-picker v-model="creditDate" type="date" value-format="yyyy-MM-dd" style="width:200px" />
                </el-form-item>
            </el-form>
            <div v-loading="creditsLoading">
                <template v-if="credits.length">
                    <el-table :data="credits" size="mini" border>
                        <el-table-column label="Transaction #" min-width="130"><template slot-scope="s">{{ s.row.invoiceNumber }}</template></el-table-column>
                        <el-table-column label="Date" width="110"><template slot-scope="s">{{ dateStr(s.row) }}</template></el-table-column>
                        <el-table-column label="Vendor" min-width="140" show-overflow-tooltip><template slot-scope="s">{{ s.row.vendor || '—' }}</template></el-table-column>
                        <el-table-column label="Credit Amount" width="120" align="right"><template slot-scope="s"><span class="io-credit">{{ money(s.row.creditAmount) }}</span></template></el-table-column>
                        <el-table-column label="Available" width="120" align="right"><template slot-scope="s">{{ money(s.row.available) }}</template></el-table-column>
                        <el-table-column label="Credits to Apply" width="160" align="right">
                            <template slot-scope="s">
                                <el-input-number v-model="creditApply[s.row._id]" :precision="2" :step="10" :min="0" :max="maxApply(s.row)" :controls="false" size="mini" style="width:130px" placeholder="0.00" />
                            </template>
                        </el-table-column>
                    </el-table>
                </template>
                <div v-else-if="!creditsLoading" class="io-empty io-nocredits">No credit notes available for this customer.</div>
            </div>

            <div class="io-paysum">
                <div class="io-paysum-row"><span>Amount to Credit</span><b class="io-credit">{{ money(creditsTotal) }}</b></div>
                <div class="io-paysum-row io-paysum-total"><span>Balance Due after</span><b :class="{ owing: creditRemaining > 0, neg: creditRemaining < 0 }">{{ money(creditRemaining) }}</b></div>
            </div>

            <span slot="footer">
                <el-button size="small" @click="creditVisible = false">Cancel</el-button>
                <el-button type="primary" size="small" :loading="applying" :disabled="!credits.length || creditRemaining < -0.005" @click="submitApplyCredit">Apply</el-button>
            </span>
        </el-dialog>

        <!-- Dispatch Status — linked: show progress; not linked: link an
             existing record or create one from this order's line items. -->
        <el-dialog :title="((orderDispatch || (linkDispatchOrder && linkDispatchOrder.dispatchLinked))
                ? 'Dispatch Status — ' : 'Create Dispatch — ') + (linkDispatchOrder ? linkDispatchOrder.invoiceNumber : '')"
            :visible.sync="linkDispatchVisible" width="820px" top="6vh" append-to-body>
            <div v-loading="dispatchLoading">
                <!-- ── Linked: the dispatch record's progress ── -->
                <template v-if="orderDispatch">
                    <div class="io-ds-head">
                        <span class="io-ds-inv">{{ orderDispatch.invoiceNumber }}</span>
                        <el-tag size="mini" :type="dispatchTag(orderDispatch.dispatchStatus)">{{ dispatchLabel(orderDispatch.dispatchStatus) }}</el-tag>
                        <span class="io-ds-progress">{{ orderDispatch.dispatchedQty }} / {{ orderDispatch.orderedQty }} units dispatched</span>
                        <span class="io-spacer" />
                        <el-button size="mini" icon="el-icon-box" @click="goDispatchPage(orderDispatch)">Open in Order Dispatch</el-button>
                    </div>

                    <template v-if="(orderDispatch.dispatchBatches || []).length">
                        <div class="io-sub">Batches <span class="io-count">— expand a batch to see what went in it</span></div>
                        <el-table :data="orderDispatch.dispatchBatches" size="mini" border max-height="380">
                            <!-- What was packed in this batch -->
                            <el-table-column type="expand">
                                <template slot-scope="b">
                                    <el-table :data="b.row.lines" size="mini" border class="io-batch-lines">
                                        <el-table-column label="iMobile SKU" width="115" show-overflow-tooltip>
                                            <template slot-scope="l">
                                                <b v-if="l.row.imbSku">{{ l.row.imbSku }}</b>
                                                <span v-else class="io-count">— not mapped</span>
                                            </template>
                                        </el-table-column>
                                        <el-table-column label="Barcode" width="105" show-overflow-tooltip>
                                            <template slot-scope="l">{{ l.row.sku || '—' }}</template>
                                        </el-table-column>
                                        <el-table-column label="Description" min-width="220" show-overflow-tooltip>
                                            <template slot-scope="l">{{ l.row.description || '—' }}</template>
                                        </el-table-column>
                                        <el-table-column label="Qty" width="70" align="right">
                                            <template slot-scope="l">{{ l.row.qty }}</template>
                                        </el-table-column>
                                    </el-table>
                                </template>
                            </el-table-column>
                            <el-table-column label="Batch" width="70" align="center">
                                <template slot-scope="b">#{{ b.row.batchNo }}</template>
                            </el-table-column>
                            <el-table-column label="Date" min-width="140">
                                <template slot-scope="b">{{ dateOnly(b.row.at) }}</template>
                            </el-table-column>
                            <el-table-column label="By" min-width="100" show-overflow-tooltip>
                                <template slot-scope="b">{{ b.row.by || '—' }}</template>
                            </el-table-column>
                            <el-table-column label="Lines" width="70" align="right">
                                <template slot-scope="b">{{ (b.row.lines || []).length }}</template>
                            </el-table-column>
                            <el-table-column label="Units" width="70" align="right">
                                <template slot-scope="b">{{ b.row.units }}</template>
                            </el-table-column>
                            <el-table-column label="Tracking #" min-width="150" show-overflow-tooltip>
                                <template slot-scope="b">{{ b.row.tracking || '—' }}</template>
                            </el-table-column>
                        </el-table>
                    </template>
                    <div v-else class="io-ds-empty">
                        <i class="el-icon-box io-ds-empty-icon" />
                        <div class="io-ds-empty-title">No batches dispatched yet</div>
                        <div class="io-ds-empty-sub">
                            The warehouse hasn't packed anything for this order.
                            Batches appear here once they scan and record one.
                        </div>
                        <el-button size="mini" icon="el-icon-box" @click="goDispatchPage(orderDispatch)">Open in Order Dispatch</el-button>
                    </div>
                </template>

                <!-- ── Not linked: create a dispatch record from this order ── -->
                <template v-else-if="!dispatchLoading">
                    <div class="io-skumap-hint">
                                Creates a dispatch record from this order's line items, linked to this order.
                                SKUs already in the <b>SKU Mapping</b> list are filled in — type any that are
                                missing (or leave them and map later on the SKU Mapping page).
                            </div>
                            <el-table v-loading="createLoading" :data="createRows" size="mini" border max-height="320"
                                empty-text="This order has no line items to dispatch.">
                                <el-table-column label="iMobile SKU" width="230">
                                    <template slot-scope="s">
                                        <el-autocomplete
                                            v-model="s.row.sku"
                                            size="mini"
                                            value-key="sku"
                                            style="width:100%"
                                            :fetch-suggestions="fetchSkuSuggestions"
                                            :debounce="400"
                                            :trigger-on-focus="false"
                                            popper-class="io-sku-suggestions"
                                            :placeholder="s.row.sku ? '' : 'Search product / SKU…'"
                                            :class="{ 'io-sku-pending': !s.row.sku }"
                                        >
                                            <template slot-scope="{ item }">
                                                <div class="sku-suggestion" :title="item.name">
                                                    <img v-if="item.imgUrl" :src="item.imgUrl" class="sku-suggestion-img" @error="onSuggestionImgError($event)" />
                                                    <div v-else class="sku-suggestion-img sku-suggestion-img-ph"><i class="el-icon-picture-outline" /></div>
                                                    <div class="sku-suggestion-info">
                                                        <div class="sku-suggestion-name">{{ item.name }}</div>
                                                        <div class="sku-suggestion-sku">{{ item.sku || 'no SKU' }}</div>
                                                    </div>
                                                </div>
                                            </template>
                                        </el-autocomplete>
                                    </template>
                                </el-table-column>
                                <el-table-column label="Barcode" min-width="120" show-overflow-tooltip>
                                    <template slot-scope="s">{{ s.row.barcode || '—' }}</template>
                                </el-table-column>
                                <el-table-column label="Description" min-width="200" show-overflow-tooltip>
                                    <template slot-scope="s">{{ s.row.description || '—' }}</template>
                                </el-table-column>
                                <el-table-column label="Qty" width="70" align="right">
                                    <template slot-scope="s">{{ s.row.quantity }}</template>
                                </el-table-column>
                            </el-table>
                            <div class="io-ds-create-foot">
                                <span class="io-count">
                                    {{ createRows.length }} line{{ createRows.length === 1 ? '' : 's' }}<template v-if="createUnmapped"> · <b>{{ createUnmapped }}</b> without a SKU (can be mapped later)</template>
                                </span>
                                <el-button type="primary" size="small" icon="el-icon-plus"
                                    :loading="creatingDispatch" :disabled="!createRows.length"
                                    @click="createDispatchFromOrder">Create Dispatch Record</el-button>
                            </div>
                </template>
            </div>
            <span slot="footer">
                <el-button size="small" @click="linkDispatchVisible = false">Close</el-button>
            </span>
        </el-dialog>

        <!-- Invoice PDF preview -->
        <el-dialog :title="(pdfTitle || 'Invoice') + ' — Invoice PDF'" :visible.sync="pdfVisible" width="60%" top="7vh" @closed="onPdfClosed">
            <div class="io-pdf-wrap">
                <iframe v-if="pdfUrl" :src="pdfUrl" class="io-pdf-frame" title="Invoice PDF" />
            </div>
            <span slot="footer">
                <span v-if="pdfGenerated" class="io-pdf-note"><i class="el-icon-info" /> Made from the order — this order has no InFlow PDF</span>
                <el-link v-if="pdfUrl" type="primary" :href="pdfUrl" target="_blank" rel="noopener" :underline="false" class="io-pdf-open"><i class="el-icon-top-right" /> Open in new tab</el-link>
                <el-button v-if="pdfGenerated" v-hasPermi="['inflow:order:create']" size="small" icon="el-icon-edit-outline" @click="openInvoiceDetails">Invoice details</el-button>
                <el-button v-if="pdfGenerated" size="small" type="primary" icon="el-icon-download" @click="downloadGeneratedPdf">Download</el-button>
                <el-button size="small" @click="pdfVisible = false">Close</el-button>
            </span>
        </el-dialog>

        <!-- The vendor's and customer's details on generated invoices — kept on
             their records, so every order of theirs uses them. -->
        <el-dialog title="Invoice details" :visible.sync="invDetailVisible" width="640px" append-to-body>
            <el-form label-position="top" size="small" class="io-invdet">
                <div class="io-invdet-head">From — {{ invDetail.vendorName || 'vendor' }}</div>
                <el-form-item label="Address">
                    <el-input v-model="invDetail.vendor.address" type="textarea" :rows="2" placeholder="12/105 Cochranes Road&#10;Moorabbin, VIC  Australia  3189" />
                </el-form-item>
                <div class="io-invdet-row">
                    <el-form-item label="Email"><el-input v-model="invDetail.vendor.email" /></el-form-item>
                    <el-form-item label="Phone"><el-input v-model="invDetail.vendor.phone" /></el-form-item>
                    <el-form-item label="ABN"><el-input v-model="invDetail.vendor.abn" /></el-form-item>
                </div>
                <div class="io-invdet-head">To — {{ invDetail.customerName || 'customer' }}</div>
                <div class="io-invdet-row">
                    <el-form-item label="Billing address (under the name)">
                        <el-input v-model="invDetail.customer.billingAddress" type="textarea" :rows="2" />
                    </el-form-item>
                    <el-form-item label="Shipping address (blank = same)">
                        <el-input v-model="invDetail.customer.shippingAddress" type="textarea" :rows="2" />
                    </el-form-item>
                </div>
                <div class="io-invdet-row">
                    <el-form-item label="Contact"><el-input v-model="invDetail.customer.contact" /></el-form-item>
                    <el-form-item label="Phone"><el-input v-model="invDetail.customer.phone" /></el-form-item>
                    <el-form-item label="Payment terms"><el-input v-model="invDetail.customer.paymentTerms" placeholder="Net 30" /></el-form-item>
                </div>
                <div class="io-invdet-hint">"Net 30" sets the due date 30 days after the invoice date. Saved for every order of this vendor and customer.</div>
            </el-form>
            <span slot="footer">
                <el-button size="small" @click="invDetailVisible = false">Cancel</el-button>
                <el-button size="small" type="primary" :loading="invDetailSaving" @click="saveInvoiceDetails">Save</el-button>
            </span>
        </el-dialog>

        <!-- New Order — create a sales order by typing its lines, or by
             importing an item-list spreadsheet into the same (editable) table.
             The file is parsed in the browser; the backend gives the order the
             same shape and side effects as a webhook-ingested one. -->
        <el-dialog title="New Sales Order" :visible.sync="createOrderVisible" width="1060px"
            append-to-body :close-on-click-modal="false">
            <el-form label-position="top" size="small" class="io-up-form" @submit.native.prevent>
                <div class="io-up-grid">
                    <el-form-item label="Order number" required>
                        <el-input v-model="createOrderForm.invoiceNumber" placeholder="e.g. SO-004001" />
                    </el-form-item>
                    <el-form-item label="Order date">
                        <el-date-picker v-model="createOrderForm.invoiceDate" type="date"
                            format="dd/MM/yyyy" value-format="dd/MM/yyyy" :clearable="false" class="io-up-full" />
                    </el-form-item>
                    <el-form-item label="Supplier" required>
                        <el-select v-model="createOrderForm.vendor" filterable allow-create default-first-option
                            placeholder="Pick a supplier — or type a new name" class="io-up-full">
                            <el-option v-for="v in filters.vendors" :key="v" :label="v" :value="v" />
                        </el-select>
                    </el-form-item>
                    <el-form-item label="Customer" required>
                        <el-select v-model="createOrderForm.customerName" filterable allow-create default-first-option
                            placeholder="Pick a customer — or type a new name" class="io-up-full">
                            <el-option v-for="c in filters.customers" :key="c" :label="c" :value="c" />
                        </el-select>
                    </el-form-item>
                </div>
            </el-form>
            <input ref="createOrderFile" type="file" accept=".xlsx,.xls,.csv" class="io-up-input" @change="onCreateOrderFile" />

            <!-- Lines: typed in, or imported from a file (then editable too). -->
            <div class="io-up-lines-head">
                <span class="io-up-lines-title">Lines</span>
                <span class="io-up-filebar-meta">
                    <b>{{ createOrderValidRows.length }}</b> line{{ createOrderValidRows.length === 1 ? '' : 's' }} ·
                    <b>{{ createOrderQty.toLocaleString() }}</b> unit{{ createOrderQty === 1 ? '' : 's' }}
                </span>
                <span v-if="createOrderFileName" class="io-up-from-file" :title="createOrderFileName">
                    <i class="el-icon-document" /> {{ createOrderFileName }}<template
                        v-if="createOrderSkipped"> · {{ createOrderSkipped }} row{{ createOrderSkipped === 1 ? '' : 's' }} skipped</template>
                </span>
                <span class="io-spacer" />
                <el-button v-if="createOrderHasContent" type="text" size="mini" class="io-up-clear" @click="clearOrderLines">Clear</el-button>
                <el-button size="mini" icon="el-icon-upload2" @click="$refs.createOrderFile.click()">Import from file</el-button>
            </div>
            <div class="io-up-lines" :class="{ 'io-up-drag': createOrderDragging }"
                @dragover.prevent="createOrderDragging = true"
                @dragleave.prevent="createOrderDragging = false"
                @drop.prevent="onCreateOrderDrop">
                <el-table ref="createOrderTable" :data="createOrderRows" size="mini" border :max-height="330" class="io-up-table io-up-edit">
                    <el-table-column type="index" width="40" align="center" />
                    <el-table-column label="Barcode" width="130">
                        <template slot-scope="s">
                            <el-input v-model="s.row.sku" size="mini" placeholder="optional" class="io-up-mono-input" />
                        </template>
                    </el-table-column>
                    <!-- Our own SKU: search the Zoho products; picking one fills
                         the SKU and the description. Saved as the line's
                         dispatch SKU. -->
                    <el-table-column label="SKU" width="150">
                        <template slot-scope="s">
                            <el-autocomplete v-model="s.row.imbSku" size="mini" value-key="sku" class="io-up-mono-input io-up-full"
                                :fetch-suggestions="fetchSkuSuggestions" :debounce="400" :trigger-on-focus="false"
                                popper-class="io-sku-suggestions" placeholder="optional"
                                @select="onPickOrderProduct(s.row, $event)">
                                <template slot-scope="{ item }">
                                    <div class="sku-suggestion" :title="item.name">
                                        <img v-if="item.imgUrl" :src="item.imgUrl" class="sku-suggestion-img" @error="onSuggestionImgError($event)" />
                                        <div v-else class="sku-suggestion-img sku-suggestion-img-ph"><i class="el-icon-picture-outline" /></div>
                                        <div class="sku-suggestion-info">
                                            <div class="sku-suggestion-name">{{ item.name }}</div>
                                            <div class="sku-suggestion-sku">{{ item.sku || 'no SKU' }}</div>
                                        </div>
                                    </div>
                                </template>
                            </el-autocomplete>
                        </template>
                    </el-table-column>
                    <el-table-column label="Description" min-width="230">
                        <template slot-scope="s">
                            <el-input v-model="s.row.description" size="mini" placeholder="Item description" class="io-up-desc"
                                :class="{ 'io-up-bad': lineBad(s.row) && !lineHasName(s.row) }" />
                        </template>
                    </el-table-column>
                    <el-table-column label="Qty" width="78" align="right">
                        <template slot-scope="s">
                            <el-input v-model="s.row.quantity" size="mini" inputmode="decimal" class="io-up-num"
                                :class="{ 'io-up-bad': lineBad(s.row) && !(lineNum(s.row.quantity) > 0) }"
                                @input="s.row.fileSubTotal = null" />
                        </template>
                    </el-table-column>
                    <el-table-column label="Unit Price" width="100" align="right">
                        <template slot-scope="s">
                            <el-input v-model="s.row.unitPrice" size="mini" inputmode="decimal" placeholder="0.00" class="io-up-num"
                                @input="s.row.fileSubTotal = null" @keyup.enter.native="onLinePriceEnter(s.$index)" />
                        </template>
                    </el-table-column>
                    <el-table-column label="Sub total" width="100" align="right">
                        <template slot-scope="s">
                            <span :class="{ 'io-dim': lineBlank(s.row) }">{{ money(lineSub(s.row)) }}</span>
                        </template>
                    </el-table-column>
                    <el-table-column width="40" align="center">
                        <template slot-scope="s">
                            <el-button type="text" size="mini" icon="el-icon-delete" class="io-up-del" title="Remove line"
                                @click="removeOrderLine(s.$index)" />
                        </template>
                    </el-table-column>
                </el-table>
                <div class="io-up-add" @click="addOrderLine(true)">
                    <i class="el-icon-plus" /> Add line
                    <span class="io-dim">— Enter in Unit Price adds one too · or drop an .xlsx / .csv item list here</span>
                </div>
            </div>
            <div v-if="createOrderBadRows" class="io-up-warn">
                <i class="el-icon-warning-outline" /> {{ createOrderBadRows }} line{{ createOrderBadRows === 1 ? ' needs' : 's need' }}
                a description (or barcode / SKU) and a quantity above 0 — fill {{ createOrderBadRows === 1 ? 'it' : 'them' }} in or remove {{ createOrderBadRows === 1 ? 'it' : 'them' }}.
            </div>

            <!-- Invoice-style totals column. -->
            <div class="io-up-totals">
                <div class="io-up-tot-row"><span>Subtotal</span><span>{{ money(createOrderSubtotal) }}</span></div>
                <div class="io-up-tot-row">
                    <el-checkbox v-model="createOrderForm.includeTax" class="io-up-gst-check">GST (10%)</el-checkbox>
                    <span :class="{ 'io-dim': !createOrderForm.includeTax }">{{ money(createOrderTax) }}</span>
                </div>
                <div class="io-up-tot-row io-up-grand"><span>Total</span><span>{{ money(createOrderTotal) }}</span></div>
            </div>
            <span slot="footer">
                <el-button size="small" @click="createOrderVisible = false">Cancel</el-button>
                <el-button type="primary" size="small" :loading="createOrderSaving"
                    :disabled="!canSubmitCreateOrder" @click="submitCreateOrder">Create Order</el-button>
            </span>
        </el-dialog>
    </div>
</template>

<script>
import { getInflowOrders, getInflowOrder, createInflowOrder, recordInflowPayment, deleteInflowPayment, getInflowFilters, getInflowOrderCredits, getInflowOrderDispatch, resolveInflowSkuMap, createInflowDispatchUpload, updateInflowInvoiceNumber, updateInflowInvoiceDetails, updateInflowOrderPrices } from '@/api/inflow'
import invoicePdfMixin from './invoicePdfMixin'
import { searchProducts } from '@/api/zoho/products/product'

export default {
    name: 'InflowSalesOrders',
    // no InFlow PDF → an invoice drawn from the order (./invoicePdfMixin)
    mixins: [invoicePdfMixin],
    data() {
        return {
            loading: false,
            rows: [],
            total: 0,
            filters: { customers: [], vendors: [] },
            dateRange: [],
            query: {
                page: 1, pageSize: 25,
                search: '', customer: '', vendor: '', status: '', type: '',
                dateFrom: '', dateTo: '', sort: 'invoiceDate', order: 'desc'
            },
            detailVisible: false, detail: null, detailLoading: false, invRenaming: false,
            // Edit prices dialog (unpaid orders, 2026-12-18)
            priceVisible: false, priceSaving: false, priceRows: [], priceIncludeTax: true,
            liPage: 1, liPageSize: 10,
            payVisible: false, payOrder: null, paying: false,
            payForm: { amount: null, date: this.today(), note: '' },
            creditVisible: false, creditOrder: null, applying: false,
            credits: [], creditsLoading: false, creditApply: {}, creditDate: this.today(),
            pdfVisible: false, pdfUrl: '', pdfTitle: '',
            // the generated invoice's parties, being edited
            invDetailVisible: false, invDetailSaving: false,
            invDetail: { vendorName: '', customerName: '', vendor: {}, customer: {} },
            linkDispatchVisible: false, linkDispatchOrder: null,
            // Dispatch Status dialog: the linked record (null = not linked),
            // plus the "create from this order" working rows.
            dispatchLoading: false, orderDispatch: null,
            createRows: [], createLoading: false, creatingDispatch: false,
            // Upload Order dialog — create a sales order from a spreadsheet.
            createOrderVisible: false, createOrderSaving: false, createOrderDragging: false,
            createOrderForm: { invoiceNumber: '', vendor: '', customerName: '', invoiceDate: '', includeTax: true },
            createOrderRows: [], createOrderSkipped: 0, createOrderFileName: ''
        }
    },
    computed: {
        // Does this user hold the payment permission? Mirrors the matcher
        // v-hasPermi uses, so the ··· menu's visibility agrees with the
        // items it would contain.
        canRecordPayment() {
            const perms = (this.$store && this.$store.getters && this.$store.getters.permissions) || []
            return perms.some(p => {
                if (p === '*:*:*' || p === 'inflow:order:payment') return true
                const g = String(p).split(':')
                const r = ['inflow', 'order', 'payment']
                if (g.length !== r.length) return false
                return g.every((seg, i) => seg === '*' || seg === r[i])
            })
        },
        // Lines that still have no iMobile SKU in the create-dispatch table.
        createUnmapped() {
            return this.createRows.filter(r => !String(r.sku || '').trim()).length
        },
        // Total credit being applied across all credit notes in the Apply Credit dialog.
        creditsTotal() {
            return this.round2(this.credits.reduce((s, c) => s + (Number(this.creditApply[c._id]) || 0), 0))
        },
        creditRemaining() {
            return this.creditOrder ? this.round2((Number(this.creditOrder.balance) || 0) - this.creditsTotal) : 0
        },
        // Prices can change while nothing is paid: no payment or credit
        // recorded, not a credit note (the backend checks the same)
        canEditPrices() {
            const o = this.detail
            return !!o && o.status === 'unpaid' && !(o.payments || []).length && !(Number(o.totalAmount) < 0)
        },
        priceChangedCount() {
            return this.priceRows.filter(r => this.priceChangedRow(r)).length
        },
        // the order subtotal moves by the changed lines' difference, as the
        // backend does (an order-level discount from InFlow stays)
        priceSubtotal() {
            const o = this.detail
            if (!o) return 0
            return this.round2((Number(o.subtotal) || 0) + this.priceRows.reduce((s, r) => s + (this.priceSub(r) - r.subFrom), 0))
        },
        priceTax() {
            return this.priceIncludeTax ? this.round2(this.priceSubtotal * 0.1) : 0
        },
        priceTotal() {
            return this.round2(this.priceSubtotal + this.priceTax)
        },
        priceCanSave() {
            if (!this.detail || this.priceRows.some(r => this.priceBad(r))) return false
            return this.priceChangedCount > 0 || this.priceTax !== this.round2(this.detail.tax)
        },
        pagedLineItems() {
            const items = (this.detail && this.detail.lineItems) || []
            const start = (this.liPage - 1) * this.liPageSize
            return items.slice(start, start + this.liPageSize)
        },
        // The lines that will be sent: a description or barcode and a
        // quantity above 0 (fully blank rows are simply ignored).
        createOrderValidRows() {
            return this.createOrderRows.filter(r => !this.lineBlank(r) && !this.lineBad(r))
        },
        // Started but unusable lines — they block Create Order until fixed.
        createOrderBadRows() {
            return this.createOrderRows.filter(r => this.lineBad(r)).length
        },
        createOrderHasContent() {
            return this.createOrderRows.some(r => !this.lineBlank(r)) || !!this.createOrderFileName
        },
        createOrderQty() {
            return this.createOrderValidRows.reduce((s, r) => s + this.lineNum(r.quantity), 0)
        },
        createOrderSubtotal() {
            return this.round2(this.createOrderValidRows.reduce((s, r) => s + this.lineSub(r), 0))
        },
        // GST is 10% of the subtotal when included; the checkbox turns it
        // off entirely for tax-free orders.
        createOrderTax() {
            return this.createOrderForm.includeTax ? this.round2(this.createOrderSubtotal * 0.1) : 0
        },
        createOrderTotal() {
            return this.round2(this.createOrderSubtotal + this.createOrderTax)
        },
        canSubmitCreateOrder() {
            const f = this.createOrderForm
            return !!(f.invoiceNumber.trim() && String(f.vendor || '').trim() &&
                String(f.customerName || '').trim() && this.createOrderValidRows.length && !this.createOrderBadRows)
        }
    },
    created() {
        if (this.$route.query.customer) this.query.customer = String(this.$route.query.customer)
        this.loadFilters()
        this.load()
        this.maybeOpenFromQuery()
    },
    // Keep-alive: deep links (?open=<orderId>, e.g. from the Order Dispatch
    // page) must also work when the page is revisited, not just on first load.
    activated() {
        this.maybeOpenFromQuery()
    },
    methods: {
        async loadFilters() {
            try {
                const r = await getInflowFilters()
                if (r && r.success) this.filters = { customers: r.customers || [], vendors: r.vendors || [] }
            } catch (e) { /* non-fatal */ }
        },
        async load() {
            this.loading = true
            try {
                const r = await getInflowOrders(this.query)
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.rows = r.rows || []
                this.total = r.total || 0
            } catch (e) {
                this.$message.error(this.msg(e, 'Failed to load sales orders'))
            } finally {
                this.loading = false
            }
        },
        reload() { this.query.page = 1; this.load() },
        onPage(p) { this.query.page = p; this.load() },
        onSize(s) { this.query.pageSize = s; this.query.page = 1; this.load() },
        onSort({ prop, order }) {
            const map = { invoiceNumber: 'invoiceNumber', customerName: 'customerName', invoiceDate: 'invoiceDate', totalAmount: 'totalAmount', paidAmount: 'paidAmount', balance: 'balance' }
            if (order) { this.query.sort = map[prop] || 'invoiceDate'; this.query.order = order === 'ascending' ? 'asc' : 'desc' }
            else { this.query.sort = 'invoiceDate'; this.query.order = 'desc' }
            this.query.page = 1
            this.load()
        },
        onDateRange(v) {
            this.query.dateFrom = v && v[0] ? v[0] : ''
            this.query.dateTo = v && v[1] ? v[1] : ''
            this.reload()
        },
        resetFilters() {
            this.dateRange = []
            Object.assign(this.query, { search: '', customer: '', vendor: '', status: '', type: '', dateFrom: '', dateTo: '', page: 1 })
            this.load()
        },
        // ?open=<orderId> opens that order's detail dialog directly (used by
        // the Order Dispatch page's invoice links). Applied once, then
        // stripped from the URL.
        maybeOpenFromQuery() {
            const id = this.$route.query && this.$route.query.open
            if (!id) return
            this.$router.replace({ query: {} })
            this.openDetail({ _id: String(id) })
        },
        async openDetail(row) {
            this.detailVisible = true
            this.detail = row
            this.liPage = 1
            this.detailLoading = true
            try {
                const r = await getInflowOrder(row._id)
                if (r && r.success) this.detail = r.order
            } catch (e) {
                this.$message.error(this.msg(e, 'Failed to load order'))
            } finally {
                this.detailLoading = false
            }
        },
        // Rename the invoice number from the detail dialog. The number is
        // also the webhook's identity key, so the backend enforces uniqueness.
        async editInvoiceNumber() {
            if (!this.detail || this.invRenaming) return
            const order = this.detail
            let value
            try {
                const r = await this.$prompt('New invoice number', `Rename ${order.invoiceNumber}`, {
                    confirmButtonText: 'Save',
                    cancelButtonText: 'Cancel',
                    inputValue: order.invoiceNumber || '',
                    inputValidator: v => !!String(v || '').trim() || 'Invoice number is required'
                })
                value = String(r.value || '').trim()
            } catch (e) {
                return // cancelled
            }
            if (!value || value === order.invoiceNumber) return
            this.invRenaming = true
            try {
                const r = await updateInflowInvoiceNumber(order._id, value)
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                order.invoiceNumber = r.invoiceNumber
                const row = this.rows.find(x => x._id === order._id)
                if (row) row.invoiceNumber = r.invoiceNumber
                this.$message.success(`Invoice number updated to ${r.invoiceNumber}`)
            } catch (e) {
                this.$message.error(this.msg(e, 'Failed to update the invoice number'))
            } finally {
                this.invRenaming = false
            }
        },
        // ── Edit prices (unpaid orders, 2026-12-18) ──
        openPriceEdit() {
            const o = this.detail
            if (!o || !this.canEditPrices) return
            this.priceRows = (o.lineItems || []).map((li, index) => ({
                index,
                sku: li.sku || '',
                description: li.description || '',
                quantity: Number(li.quantity) || 0,
                from: this.round2(li.unitPrice || 0),
                subFrom: this.round2(li.subTotal || 0),
                price: String(this.round2(li.unitPrice || 0))
            }))
            // GST as the order has it; an order with nothing priced yet starts
            // with GST on, like New Order
            this.priceIncludeTax = Number(o.tax) !== 0 || !Number(o.subtotal)
            this.priceVisible = true
            this.$nextTick(() => this.priceFocus(0))
        },
        priceNum(r) {
            const s = String(r.price == null ? '' : r.price).trim()
            return s === '' ? NaN : Number(s)
        },
        priceBad(r) {
            const n = this.priceNum(r)
            return !Number.isFinite(n) || n < 0 || n > 1000000
        },
        priceChangedRow(r) {
            return !this.priceBad(r) && this.round2(this.priceNum(r)) !== r.from
        },
        // an unchanged line keeps its own subtotal (a discount on it stays)
        priceSub(r) {
            return this.priceChangedRow(r) ? this.round2(r.quantity * this.round2(this.priceNum(r))) : r.subFrom
        },
        priceRowClass({ row }) {
            return this.priceBad(row) ? 'io-price-row-bad' : this.priceChangedRow(row) ? 'io-price-row-changed' : ''
        },
        priceFocus(i) {
            const el = document.querySelectorAll('.io-price-input input')[i]
            if (el) el.focus()
        },
        // Enter: the next line's price
        priceNext(i) {
            this.priceFocus(i + 1)
        },
        async savePrices() {
            const o = this.detail
            if (!o || !this.priceCanSave || this.priceSaving) return
            const lines = this.priceRows.filter(r => this.priceChangedRow(r))
                .map(r => ({ index: r.index, sku: r.sku, unitPrice: this.round2(this.priceNum(r)) }))
            this.priceSaving = true
            try {
                const r = await updateInflowOrderPrices(o._id, { lines, includeTax: this.priceIncludeTax })
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.$message.success(r.changed ? `Prices saved — total ${this.money(r.totalAmount)}` : 'Nothing changed')
                this.priceVisible = false
                this.openDetail(o)
                this.load()
            } catch (e) {
                this.$message.error(this.msg(e, 'Failed to save the prices'))
            } finally {
                this.priceSaving = false
            }
        },
        // (openPdf comes from invoicePdfMixin) the order with its lines + parties
        async loadOrderForPdf(id) {
            const r = await getInflowOrder(id)
            return r && r.success !== false ? r.order : null
        },
        openInvoiceDetails() {
            const o = this.pdfGenerated
            if (!o) return
            const p = o.invoiceParties || {}
            const v = p.vendor || {}
            const c = p.customer || {}
            this.invDetail = {
                orderId: o._id,
                vendorName: v.name || o.vendor || '',
                customerName: c.name || o.customerName || '',
                vendor: { address: v.address || '', email: v.email || '', phone: v.phone || '', abn: v.abn || '' },
                customer: { billingAddress: c.billingAddress || '', shippingAddress: c.shippingAddress || '', contact: c.contact || '', phone: c.phone || '', paymentTerms: c.paymentTerms || '' }
            }
            this.invDetailVisible = true
        },
        async saveInvoiceDetails() {
            this.invDetailSaving = true
            try {
                const r = await updateInflowInvoiceDetails(this.invDetail.orderId, { vendor: this.invDetail.vendor, customer: this.invDetail.customer })
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                const order = { ...this.pdfGenerated, invoiceParties: r.invoiceParties }
                if (this.detail && this.detail._id === order._id) this.$set(this.detail, 'invoiceParties', r.invoiceParties)
                this.invDetailVisible = false
                this.showGeneratedPdf(order)
                this.$message.success('Invoice details saved')
            } catch (e) {
                this.$message.error(this.msg(e, 'Failed to save the invoice details'))
            } finally {
                this.invDetailSaving = false
            }
        },
        // Record Payment — cash only.
        openPayment(row) {
            this.payOrder = row
            this.payForm = { amount: row.balance > 0 ? this.round2(row.balance) : null, date: this.today(), note: '' }
            this.payVisible = true
        },
        async submitPayment() {
            const amount = Number(this.payForm.amount)
            if (!isFinite(amount) || amount <= 0) { this.$message.warning('Enter a positive amount.'); return }
            const bal = this.round2(Number(this.payOrder.balance) || 0)
            if (amount > bal + 0.005) {
                this.$message.warning(`Amount can't exceed the balance due of ${this.money(bal)}.`)
                return
            }
            this.paying = true
            try {
                const r = await recordInflowPayment(this.payOrder._id, { amount, date: this.payForm.date, note: this.payForm.note })
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.$message.success('Payment recorded')
                this.payVisible = false
                if (this.detail && this.detail._id === r.order._id) this.detail = r.order
                this.load()
            } catch (e) {
                this.$message.error(this.msg(e, 'Failed to record payment'))
            } finally {
                this.paying = false
            }
        },
        // Apply Credit — apply available credit notes against the balance (no cash).
        async openApplyCredit(row) {
            this.creditOrder = row
            this.creditDate = this.today()
            this.credits = []
            this.creditApply = {}
            this.creditVisible = true
            this.creditsLoading = true
            try {
                const r = await getInflowOrderCredits(row._id)
                if (r && r.success) {
                    this.credits = r.credits || []
                    const map = {}
                    this.credits.forEach(c => { map[c._id] = null })
                    this.creditApply = map
                }
            } catch (e) { this.$message.error(this.msg(e, 'Failed to load credits')) }
            finally { this.creditsLoading = false }
        },
        // Max credit that can go on one row: capped by both its available credit
        // and the balance left after the other rows' amounts.
        maxApply(row) {
            const other = this.round2(this.creditsTotal - (Number(this.creditApply[row._id]) || 0))
            const room = this.round2((Number(this.creditOrder && this.creditOrder.balance) || 0) - other)
            return Math.max(0, Math.min(Number(row.available) || 0, room))
        },
        async submitApplyCredit() {
            const creditsPayload = this.credits
                .map(c => ({ creditNoteId: c._id, amount: this.round2(Number(this.creditApply[c._id]) || 0), available: c.available, invoiceNumber: c.invoiceNumber }))
                .filter(c => c.amount > 0)
            if (!creditsPayload.length) { this.$message.warning('Enter a credit amount to apply.'); return }
            for (const c of creditsPayload) {
                if (c.amount > c.available + 0.005) {
                    this.$message.warning(`Only ${this.money(c.available)} available on ${c.invoiceNumber}.`)
                    return
                }
            }
            const bal = this.round2(Number(this.creditOrder.balance) || 0)
            if (this.creditsTotal > bal + 0.005) {
                this.$message.warning(`Credit applied can't exceed the balance due of ${this.money(bal)}.`)
                return
            }
            this.applying = true
            try {
                const r = await recordInflowPayment(this.creditOrder._id, {
                    amount: 0,
                    date: this.creditDate,
                    credits: creditsPayload.map(c => ({ creditNoteId: c.creditNoteId, amount: c.amount }))
                })
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.$message.success('Credit applied')
                this.creditVisible = false
                if (this.detail && this.detail._id === r.order._id) this.detail = r.order
                this.load()
            } catch (e) {
                this.$message.error(this.msg(e, 'Failed to apply credit'))
            } finally {
                this.applying = false
            }
        },
        deletePayment(payment) {
            this.$confirm(`Delete this payment of ${this.money(payment.amount)}?`, 'Delete payment', {
                type: 'warning', confirmButtonText: 'Delete', cancelButtonText: 'Cancel'
            }).then(async () => {
                try {
                    const r = await deleteInflowPayment(this.detail._id, payment._id)
                    if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                    this.$message.success('Payment deleted')
                    this.detail = r.order
                    this.load()
                } catch (e) {
                    this.$message.error(this.msg(e, 'Failed to delete payment'))
                }
            }).catch(() => {})
        },
        // Would the ··· menu have anything in it for this row? It only
        // holds the payment actions now — dispatch is inline.
        hasRowMenu(row) {
            if (!row) return false
            if (row.status === 'credit') return false
            return this.canRecordPayment
        },
        // Dispatch — linked: show the dispatch record's progress; not
        // linked: offer to create one from this order's line items. The
        // record lives on the Order Dispatch page either way.
        async openDispatchStatus(row) {
            this.linkDispatchOrder = row
            this.orderDispatch = null
            this.createRows = []
            this.linkDispatchVisible = true
            this.dispatchLoading = true
            try {
                const r = await getInflowOrderDispatch(row._id)
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.orderDispatch = r.dispatch || null
            } catch (e) {
                this.$message.error(this.msg(e, 'Failed to load dispatch status'))
            } finally {
                this.dispatchLoading = false
            }
            if (!this.orderDispatch) this.buildCreateRows(row)
        },
        // Seed the create table from the order's line items, prefilling the
        // SKUs already known to the SKU Mapping list.
        async buildCreateRows(row) {
            this.createLoading = true
            try {
                let items = row.lineItems
                if (!Array.isArray(items)) {
                    const r = await getInflowOrder(row._id)
                    items = (r && r.order && r.order.lineItems) || []
                }
                const rows = items.map(li => ({
                    barcode: (li && li.sku) || '',
                    description: (li && li.description) || '',
                    quantity: Number(li && li.quantity) || 0,
                    sku: (li && li.imbSku) || ''
                })).filter(r => r.quantity > 0)
                const need = [...new Set(rows.filter(r => !r.sku && r.barcode).map(r => r.barcode))]
                if (need.length) {
                    const m = await resolveInflowSkuMap(need)
                    const map = (m && m.map) || {}
                    rows.forEach(r => { if (!r.sku && map[r.barcode]) r.sku = map[r.barcode] })
                }
                this.createRows = rows
            } catch (e) {
                this.$message.error(this.msg(e, 'Failed to prepare the dispatch lines'))
            } finally {
                this.createLoading = false
            }
        },
        async createDispatchFromOrder() {
            const order = this.linkDispatchOrder
            if (!order || !this.createRows.length) return
            this.creatingDispatch = true
            try {
                const r = await createInflowDispatchUpload({
                    invoiceNumber: order.invoiceNumber,
                    orderId: order._id,
                    // The customer is inherited from the linked order server
                    // side — sending the name would 404 for any customer not
                    // in inflow_customers under exactly that spelling.
                    rows: this.createRows.map(x => ({
                        barcode: x.barcode,
                        sku: String(x.sku || '').trim(),
                        description: x.description,
                        quantity: x.quantity
                    }))
                })
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                const bits = [`Dispatch record created — ${r.lines} line items`]
                if (r.unmappedLines) bits.push(`${r.unmappedLines} to map later`)
                this.$message.success(bits.join(', '))
                this.markOrderDispatched(order)
                // Re-open on the status view so the user sees what was created.
                this.openDispatchStatus(order)
            } catch (e) {
                this.$message.error(this.msg(e, 'Failed to create dispatch record'))
            } finally {
                this.creatingDispatch = false
            }
        },
        // A dispatch record now exists for this order: reveal the row's
        // Dispatch Status action and drop the detail dialog's create button
        // without waiting for a reload.
        markOrderDispatched(order) {
            if (!order) return
            this.$set(order, 'dispatchLinked', true)
            const row = this.rows.find(r => String(r._id) === String(order._id))
            if (row) this.$set(row, 'dispatchLinked', true)
            if (this.detail && String(this.detail._id) === String(order._id)) {
                this.$set(this.detail, 'dispatchLinked', true)
            }
        },
        goDispatchPage(rec) {
            this.linkDispatchVisible = false
            this.$router.push({ path: '/inflow/orderDispatch', query: { search: (rec && rec.invoiceNumber) || '' } })
        },
        // Never below zero: a batch can over-dispatch against a line (a
        // substitution, a correction) and "-2 remaining" reads as a bug.
        lineRemaining(row) {
            return Math.max(0, (Number(row.quantity) || 0) - (Number(row.dispatchedQty) || 0))
        },
        dispatchTag(s) { return { pending: 'danger', partial: 'warning', dispatched: 'success', closed: 'info' }[s] || 'info' },
        dispatchLabel(s) { return { pending: 'Pending', partial: 'Partial', dispatched: 'Dispatched', closed: 'Closed' }[s] || s },
        async fetchSkuSuggestions(query, cb) {
            const q = (query || '').trim()
            if (!q) { cb([]); return }
            try {
                const res = await searchProducts(q)
                if (!res || !res.success) { cb([]); return }
                cb((Array.isArray(res.data) ? res.data : []).map(p => ({
                    // Zoho Commerce sends names HTML-encoded (13&quot; → 13")
                    name: this.decodeEntities(p.name || p.product_name || p.title || ''),
                    imgUrl: this.productImage(p),
                    sku: p.sku
                        || (Array.isArray(p.skus) && p.skus[0] && p.skus[0].sku)
                        || (p.variants && p.variants[0] && p.variants[0].sku)
                        || ''
                })))
            } catch (e) {
                cb([])
            }
        },
        // The product's first image on the store, 100×100 (same source as
        // the Purchase Order picker); a broken image just hides itself.
        productImage(p) {
            const BASE = 'https://www.imobilestore.com.au'
            const abs = (path) => !path ? '' : /^https?:\/\//i.test(path) ? path : BASE + (path.startsWith('/') ? '' : '/') + path
            const d = Array.isArray(p.documents) && p.documents[0]
            if (d && d.file_name && d.document_id) return `${BASE}/product-images/${d.file_name}/${d.document_id}/100x100`
            const i = Array.isArray(p.images) && p.images[0]
            if (i) return abs(i.image_url || i.url || i.path || i.image_path || '')
            return abs(p.image_url || p.image || p.image_path || '')
        },
        onSuggestionImgError(e) { if (e && e.target) e.target.style.display = 'none' },
        decodeEntities(str) {
            if (!str) return ''
            const el = document.createElement('textarea')
            el.innerHTML = String(str)
            return el.value
        },
        statusTag(s) { return { unpaid: 'danger', partial: 'warning', paid: 'success', credit: 'info' }[s] || 'info' },
        statusLabel(s) { return { unpaid: 'Unpaid', partial: 'Partial', paid: 'Paid', credit: 'Credit' }[s] || s },
        // ── New Order (type the lines, or import a spreadsheet) ───────
        openCreateOrder() {
            const d = new Date(); const p = n => String(n).padStart(2, '0')
            this.createOrderForm = {
                invoiceNumber: '', vendor: '', customerName: '',
                invoiceDate: `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`,
                includeTax: true
            }
            this.createOrderRows = [this.newOrderLine()]
            this.createOrderSkipped = 0
            this.createOrderFileName = ''
            this.createOrderVisible = true
            if (this.$refs.createOrderFile) this.$refs.createOrderFile.value = ''
        },
        // One editable line. quantity / unitPrice hold what was typed;
        // fileSubTotal is an imported file's own sub total, kept until the
        // line's quantity or price is edited.
        newOrderLine(v = {}) {
            return {
                sku: v.sku || '', imbSku: v.imbSku || '', itemNo: v.itemNo || '', description: v.description || '',
                quantity: v.quantity == null ? '' : v.quantity,
                unitPrice: v.unitPrice == null ? '' : v.unitPrice,
                fileSubTotal: v.fileSubTotal == null ? null : v.fileSubTotal
            }
        },
        // " $1,925.00 " → 1925 (keeps a leading minus for credits); blank → 0.
        lineNum(v) {
            const n = Number(String(v == null ? '' : v).replace(/[^0-9.\-]/g, ''))
            return isFinite(n) ? n : 0
        },
        lineHasName(r) { return !!(String(r.sku || '').trim() || String(r.imbSku || '').trim() || String(r.description || '').trim()) },
        // A product picked in the SKU column fills the SKU and the description.
        onPickOrderProduct(row, item) {
            row.imbSku = (item && item.sku) || ''
            if (item && item.name) row.description = item.name
            if (item && !item.sku) this.$message.warning('That product has no SKU in Zoho — only the description was filled in.')
        },
        lineBlank(r) {
            return !this.lineHasName(r) && !String(r.quantity == null ? '' : r.quantity).trim() &&
                !String(r.unitPrice == null ? '' : r.unitPrice).trim()
        },
        lineBad(r) { return !this.lineBlank(r) && !(this.lineHasName(r) && this.lineNum(r.quantity) > 0) },
        lineSub(r) {
            return r.fileSubTotal != null ? r.fileSubTotal : this.round2(this.lineNum(r.quantity) * this.lineNum(r.unitPrice))
        },
        addOrderLine(focus) {
            this.createOrderRows.push(this.newOrderLine())
            if (focus) this.focusLastLine()
        },
        // Enter in the last line's Unit Price starts the next line.
        onLinePriceEnter(index) {
            if (index === this.createOrderRows.length - 1) this.addOrderLine(true)
        },
        focusLastLine() {
            this.$nextTick(() => {
                const t = this.$refs.createOrderTable
                const inputs = t && t.$el ? t.$el.querySelectorAll('.io-up-desc input') : []
                if (inputs.length) inputs[inputs.length - 1].focus()
            })
        },
        removeOrderLine(index) {
            this.createOrderRows.splice(index, 1)
            if (!this.createOrderRows.length) this.createOrderRows.push(this.newOrderLine())
        },
        clearOrderLines() {
            this.createOrderRows = [this.newOrderLine()]
            this.createOrderFileName = ''
            this.createOrderSkipped = 0
        },
        onCreateOrderFile(e) {
            const file = e.target.files && e.target.files[0]
            if (file) this.parseCreateOrderFile(file)
        },
        onCreateOrderDrop(e) {
            this.createOrderDragging = false
            const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]
            if (file) this.parseCreateOrderFile(file)
        },
        async parseCreateOrderFile(file) {
            // Reset the input so picking the same file again re-fires change.
            if (this.$refs.createOrderFile) this.$refs.createOrderFile.value = ''
            try {
                const XLSX = await import('xlsx')
                const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' })
                const sheet = wb.Sheets[wb.SheetNames[0]]
                const rows = sheet ? XLSX.utils.sheet_to_json(sheet, { defval: '' }) : []
                if (!rows.length) { this.$message.warning('The file has no data rows.'); return }
                // Header cells arrive with real-world noise (" Unit Price ") —
                // match trimmed + lowercased, first name wins.
                const headers = Object.keys(rows[0])
                const key = (...names) => headers.find(h => names.includes(String(h).trim().toLowerCase()))
                const barcodeKey = key('barcode')
                const itemNoKey = key('no_', 'item no', 'item no.')
                const descKey = key('description')
                const qtyKey = key('quantity', 'qty')
                const priceKey = key('unit price', 'unitprice', 'price')
                const subKey = key('sub total', 'subtotal', 'sub_total', 'amount')
                const missing = [!descKey && '"Description"', !qtyKey && '"Quantity"'].filter(Boolean)
                if (missing.length) {
                    this.$message.warning(`The file is missing the ${missing.join(', ')} column${missing.length > 1 ? 's' : ''}.`)
                    return
                }
                // " $1,925.00 " → 1925 (keeps a leading minus for credits).
                const moneyNum = v => {
                    const n = Number(String(v == null ? '' : v).replace(/[^0-9.\-]/g, ''))
                    return isFinite(n) ? n : 0
                }
                const parsed = []
                let skipped = 0
                for (const r of rows) {
                    const sku = barcodeKey ? String(r[barcodeKey] == null ? '' : r[barcodeKey]).trim() : ''
                    const itemNo = itemNoKey ? String(r[itemNoKey] == null ? '' : r[itemNoKey]).trim() : ''
                    const description = String(r[descKey] == null ? '' : r[descKey]).trim()
                    const quantity = moneyNum(r[qtyKey])
                    // The grand-total row (all cells blank but the sub total)
                    // lands here along with any junk rows.
                    if ((!sku && !description) || quantity <= 0) { skipped++; continue }
                    const unitPrice = this.round2(priceKey ? moneyNum(r[priceKey]) : 0)
                    const rawSub = subKey ? String(r[subKey]).trim() : ''
                    parsed.push(this.newOrderLine({
                        sku, itemNo, description, quantity, unitPrice,
                        fileSubTotal: rawSub ? this.round2(moneyNum(rawSub)) : null
                    }))
                }
                if (!parsed.length) { this.$message.warning('No usable rows — every row needs a positive Quantity and a Barcode or Description.'); return }
                // Lines already typed: replace them, or add the file's below.
                const typed = this.createOrderRows.filter(r => !this.lineBlank(r))
                let keep = []
                if (typed.length) {
                    const choice = await this.$confirm(
                        `The order already has ${typed.length} line${typed.length === 1 ? '' : 's'}. Replace ${typed.length === 1 ? 'it' : 'them'} with the ${parsed.length} from ${file.name}, or add the file's lines below?`,
                        'Import lines', {
                            confirmButtonText: 'Replace', cancelButtonText: 'Add below',
                            distinguishCancelAndClose: true, type: 'warning'
                        }).then(() => 'replace', action => (action === 'cancel' ? 'add' : null))
                    if (!choice) return
                    if (choice === 'add') keep = typed
                }
                this.createOrderRows = [...keep, ...parsed]
                this.createOrderFileName = file.name
                this.createOrderSkipped = skipped
                if (!priceKey) this.$message.warning('No Unit Price column found — all prices imported as $0.')
            } catch (err) {
                this.$message.error('Could not read the file.')
            }
        },
        async submitCreateOrder() {
            if (!this.canSubmitCreateOrder) return
            this.createOrderSaving = true
            try {
                const f = this.createOrderForm
                const r = await createInflowOrder({
                    invoiceNumber: f.invoiceNumber.trim(),
                    vendor: String(f.vendor || '').trim(),
                    customerName: String(f.customerName || '').trim(),
                    invoiceDate: f.invoiceDate || undefined,
                    tax: this.createOrderTax,
                    lineItems: this.createOrderValidRows.map(r => ({
                        sku: String(r.sku || '').trim(),
                        imbSku: String(r.imbSku || '').trim(),
                        itemNo: String(r.itemNo || '').trim(),
                        description: String(r.description || '').trim(),
                        quantity: this.lineNum(r.quantity),
                        unitPrice: this.round2(this.lineNum(r.unitPrice)),
                        subTotal: this.lineSub(r)
                    }))
                })
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                const bits = [`Order ${r.invoiceNumber} created — ${r.lines} line items, ${this.money(r.totalAmount)}`]
                if (r.mapped) bits.push(`${r.mapped} line${r.mapped === 1 ? '' : 's'} SKU-mapped`)
                this.$message.success(bits.join(', '))
                this.createOrderVisible = false
                this.reload()
                // A typed-in supplier/customer should appear in the pickers.
                this.loadFilters()
            } catch (e) {
                this.$message.error(this.msg(e, 'Failed to create the sales order'))
            } finally {
                this.createOrderSaving = false
            }
        },
        dateStr(o) {
            if (o && o.invoiceDateRaw) return o.invoiceDateRaw
            if (o && o.invoiceDate) { const d = new Date(o.invoiceDate); if (!isNaN(d)) return d.toLocaleDateString('en-AU') }
            return '—'
        },
        dateOnly(v) { if (!v) return '—'; const d = new Date(v); return isNaN(d) ? '—' : d.toLocaleDateString('en-AU') },
        money(v) {
            const n = Number(v)
            if (!isFinite(n)) return '—'
            return (n < 0 ? '-$' : '$') + Math.abs(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
        },
        round2(v) { return Math.round(Number(v) * 100) / 100 },
        today() { const d = new Date(); const p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}` },
        msg(e, fallback) { return (e.response && e.response.data && e.response.data.message) || e.message || fallback }
    }
}
</script>

<style lang="scss" scoped>
.inflow-orders { padding: 12px 16px; }
.io-filters { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 10px; }
.f-search { width: 240px; }
.f-sel { width: 120px; }
.f-sel-w { width: 170px; }
.f-date { width: 240px; }
.io-spacer { flex: 1; }
.io-meta { font-size: 12px; color: #909399; margin-right: 6px; white-space: nowrap; }
.io-pager { margin-top: 10px; text-align: right; }
.io-cn { margin-left: 6px; }
.io-inv { line-height: 1.3; }
.io-vendor { font-size: 11px; color: #909399; line-height: 1.3; margin-top: 1px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.neg { color: #67C23A; }
.owing { color: #E6A23C; font-weight: 600; }
.io-desc { margin-bottom: 6px; }
.io-sub { font-weight: 600; font-size: 13px; color: #303133; margin: 14px 0 6px; }
.io-count { color: #909399; font-weight: normal; }
.io-empty { color: #909399; font-size: 12px; }
.io-payinfo { font-size: 13px; color: #606266; margin-bottom: 12px; }
.io-credit { color: #67C23A; font-weight: 600; }
.io-li-desc { color: #303133; line-height: 1.3; }
.io-li-sku { font-size: 12px; color: #909399; line-height: 1.3; margin-top: 1px; }
.io-li-pager { margin-top: 8px; text-align: right; }
.io-nocredits { margin: 10px 0; }
.io-paysum { margin-top: 16px; margin-left: auto; width: 320px; border-top: 1px solid #ebeef5; padding-top: 10px; }
.io-paysum-row { display: flex; justify-content: space-between; font-size: 13px; color: #606266; padding: 3px 0; }
.io-paysum-total { border-top: 1px solid #ebeef5; margin-top: 4px; padding-top: 8px; font-size: 14px; color: #303133; }
.io-paysum-total b { font-size: 15px; }
.io-pdf-wrap { height: 72vh; background: #f2f3f5; }
.io-pdf-frame { width: 100%; height: 100%; border: none; display: block; }
.io-pdf-open { margin-right: 12px; }
.io-del { color: #F56C6C; }
.io-inv-edit { padding: 2px; margin-left: 8px; }
.io-price-btn { float: right; padding: 0; font-weight: normal; }
.io-price-alert { margin-bottom: 10px; }
.io-price-was { font-size: 11px; color: #909399; text-decoration: line-through; margin-top: 2px; }
.io-price-bad ::v-deep .el-input__inner { border-color: #F56C6C; }
::v-deep .io-price-row-changed > td { background: #fdf6ec !important; }
::v-deep .io-price-row-bad > td { background: #fef0f0 !important; }
.io-price-foot { display: flex; justify-content: space-between; align-items: center; margin-top: 12px; flex-wrap: wrap; gap: 8px; }
.io-price-sum { display: flex; gap: 18px; font-size: 13px; color: #606266; }
.io-price-sum b { color: #303133; }
.io-price-note { margin-right: 12px; font-size: 12px; }
.io-more-btn { padding: 0 4px; }
.io-disp-tag { cursor: pointer; }
.io-disp-create { padding: 2px 0; }
.io-disp-units { margin-left: 8px; }
.io-disp-done { color: #67c23a; font-weight: 600; }
.io-disp-rem { color: #e6a23c; font-weight: 600; }
// Row actions stacked one per line, centred in the cell. Element's
// sibling-button margin is zeroed so the stack spacing is just the gap.
.io-actions {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    .el-button { margin-left: 0; padding-top: 2px; padding-bottom: 2px; }
}
.el-dropdown { vertical-align: middle; }
.io-skumap-hint { font-size: 13px; color: #606266; line-height: 1.6; margin-bottom: 12px; }
.io-ds-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 4px; }
.io-ds-inv { font-weight: 600; font-size: 15px; color: #303133; }
.io-ds-progress { font-size: 12px; color: #909399; }
.io-spacer { flex: 1; }
.io-ds-create-foot { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 10px; flex-wrap: wrap; }
.io-batch-lines { margin: 4px 12px; width: calc(100% - 24px); }
.io-ds-empty {
    margin-top: 14px;
    padding: 26px 16px;
    border: 1px dashed #dcdfe6;
    border-radius: 8px;
    background: #fafbfc;
    text-align: center;
}
.io-ds-empty-icon { font-size: 30px; color: #c0c4cc; }
.io-ds-empty-title { margin-top: 8px; font-size: 14px; color: #606266; font-weight: 500; }
.io-ds-empty-sub { margin: 4px 0 12px; font-size: 12px; color: #909399; line-height: 1.6; }
.io-sku-pending ::v-deep .el-input__inner { border-color: #E6A23C; }

// Upload Order dialog
.io-up-input { display: none; }
.io-up-full { width: 100%; }
.io-dim { color: #909399; }
// Two-column, top-labelled form — half the height of the stacked layout.
.io-up-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    column-gap: 16px;
    .el-form-item { margin-bottom: 12px; }
    ::v-deep .el-form-item__label { padding-bottom: 2px; line-height: 1.4; }
}
// Lines: a header bar (counts, imported file, Clear / Import from file)…
.io-up-lines-head {
    display: flex; align-items: center; gap: 10px;
    margin: 2px 0 6px;
}
.io-up-lines-title { font-size: 13px; font-weight: 600; color: #303133; }
.io-up-filebar-meta { font-size: 12px; color: #909399; b { color: #606266; } }
.io-up-from-file {
    font-size: 12px; color: #409EFF; max-width: 300px;
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.io-up-clear { color: #909399; padding: 0 4px; }
// …the editable table, which is also a drop target for an item-list file…
.io-up-lines {
    border-radius: 6px;
    outline: 2px dashed transparent; outline-offset: 2px;
    transition: outline-color .15s, background .15s;
}
.io-up-drag { outline-color: #409EFF; background: #ecf5ff; }
.io-up-table { width: 100%; }
.io-up-edit {
    ::v-deep .el-table__cell { padding: 3px 0; }
    ::v-deep .el-input__inner { border-color: transparent; background: transparent; padding: 0 6px; }
    ::v-deep .el-input__inner:hover { border-color: #dcdfe6; }
    ::v-deep .el-input__inner:focus { border-color: #409EFF; background: #fff; }
}
.io-up-mono-input ::v-deep .el-input__inner { font-family: Menlo, Consolas, monospace; font-size: 12px; }
.io-up-num ::v-deep .el-input__inner { text-align: right; }
.io-up-edit .io-up-bad ::v-deep .el-input__inner { border-color: #f56c6c; background: #fef0f0; }
.io-up-del { color: #c0c4cc; padding: 0; &:hover { color: #f56c6c; } }
// …an "Add line" row under it…
.io-up-add {
    padding: 7px 10px; margin-top: -1px;
    border: 1px dashed #dcdfe6; border-radius: 0 0 4px 4px;
    font-size: 12px; color: #409EFF; cursor: pointer;
    &:hover { background: #f5f9ff; border-color: #409EFF; }
    i { margin-right: 4px; }
    .io-dim { margin-left: 4px; }
}
// …and a note when a started line can't be sent yet.
.io-up-warn { margin-top: 8px; font-size: 12px; color: #e6a23c; i { margin-right: 4px; } }
// Invoice-style totals column, right-aligned under the table.
.io-up-totals { display: flex; flex-direction: column; align-items: flex-end; margin-top: 10px; }
.io-up-tot-row {
    display: flex; align-items: center; justify-content: space-between;
    width: 240px; padding: 3px 0;
    font-size: 13px; color: #606266;
}
.io-up-gst-check ::v-deep .el-checkbox__label { font-size: 13px; color: #606266; padding-left: 6px; }
.io-up-grand {
    margin-top: 4px; padding-top: 7px;
    border-top: 1px solid #ebeef5;
    font-size: 15px; font-weight: 600; color: #303133;
}
/* generated invoices (no InFlow PDF) */
.io-pdf-note { float: left; line-height: 32px; font-size: 12px; color: #909399; i { margin-right: 4px; } }
.io-invdet-head { font-size: 13px; font-weight: 600; color: #303133; margin: 4px 0 8px; }
.io-invdet-row { display: flex; gap: 12px; > * { flex: 1; } }
.io-invdet-hint { font-size: 12px; color: #909399; }
</style>

<style>
/* Zoho product suggestions for the create-dispatch SKU inputs — unscoped
   because Element UI teleports the dropdown outside the component root. */
.io-sku-suggestions { min-width: 460px !important; width: auto !important; }
.io-sku-suggestions li { line-height: normal !important; padding: 6px 14px !important; }
.io-sku-suggestions .sku-suggestion { display: flex; align-items: center; gap: 10px; padding: 4px 0; min-width: 0; }
.io-sku-suggestions .sku-suggestion-img {
    width: 40px; height: 40px; flex-shrink: 0; border-radius: 4px;
    object-fit: cover; background: #f5f7fa; border: 1px solid #ebeef5;
}
.io-sku-suggestions .sku-suggestion-img-ph { display: flex; align-items: center; justify-content: center; color: #c0c4cc; font-size: 18px; }
.io-sku-suggestions .sku-suggestion-info { flex: 1; min-width: 0; overflow: hidden; line-height: 1.4; }
.io-sku-suggestions .sku-suggestion-name {
    font-weight: 500; font-size: 13px;
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.io-sku-suggestions .sku-suggestion-sku { color: #909399; font-size: 12px; }
</style>
