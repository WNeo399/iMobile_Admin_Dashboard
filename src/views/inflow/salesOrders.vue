<template>
    <div class="inflow-orders app-container">
        <!-- Whose orders (2026-12-31): the page shows one vendor at a time —
             the default vendor to start with — or all of them. -->
        <div class="io-vhead">
            <el-dropdown trigger="click" placement="bottom-start" @command="pickVendor">
                <span class="io-vhead-name" title="Switch company">{{ query.vendor || "All companies" }}<i class="el-icon-arrow-down io-vhead-arrow" /></span>
                <el-dropdown-menu slot="dropdown" class="io-vhead-menu">
                    <el-dropdown-item v-for="v in vendorChoices" :key="v" :command="v" :class="{ 'is-current': v === query.vendor }">{{ v }}</el-dropdown-item>
                    <el-dropdown-item command="" divided :class="{ 'is-current': !query.vendor }">All companies</el-dropdown-item>
                </el-dropdown-menu>
            </el-dropdown>
        </div>

        <!-- What to look for, and the page's main action -->
        <div class="io-filters">
            <el-input v-model="query.search" size="small" clearable class="f-search"
                placeholder="Search order #, custom #, customer"
                @keyup.enter.native="reload" @clear="reload">
                <el-button slot="append" icon="el-icon-search" title="Search" @click="reload" />
            </el-input>
            <el-select v-model="query.customer" size="small" clearable filterable placeholder="Customer" class="f-sel-w" @change="reload">
                <el-option v-for="c in filters.customers" :key="c" :label="c" :value="c" />
            </el-select>
            <el-date-picker v-model="dateRange" size="small" type="daterange" value-format="yyyy-MM-dd"
                start-placeholder="From" end-placeholder="To" class="f-date" @change="onDateRange" />
            <el-button v-if="hasFilters" size="small" type="text" icon="el-icon-refresh-left" class="io-reset" @click="resetFilters">Reset</el-button>
            <span class="io-spacer" />
            <el-button v-if="canCreate" size="small" type="primary"
                icon="el-icon-plus" @click="openCreateOrder">New Order</el-button>
        </div>

        <!-- The status tabs sit on the table: one click filters, the number is
             how many orders the status holds under the filters above. Credit
             notes are not here: they have their own page (InFlow → Credit Notes). -->
        <div class="io-bar">
            <div class="io-tabs">
                <button v-for="t in statusTabs" :key="t.key" type="button" class="io-tab"
                    :class="['io-tab-' + t.key, { 'is-active': query.status === t.value, 'is-empty': t.count === 0 }]"
                    @click="setStatus(t.value)">{{ t.label }}<span v-if="t.count != null" class="io-tab-n">{{ t.count.toLocaleString() }}</span></button>
            </div>
        </div>

        <el-table v-loading="loading" :data="rows" border size="mini" height="calc(100vh - 288px)" class="io-table"
            empty-text="No orders match" @sort-change="onSort">
            <el-table-column prop="invoiceNumber" label="Order #" min-width="170" sortable="custom">
                <template slot-scope="s">
                    <div class="io-inv">
                        <el-link type="primary" :underline="false" @click="openDetail(s.row)">{{ orderNoText(s.row) }}</el-link>
                        <el-tag v-if="s.row.isCreditNote" size="mini" type="info" class="io-cn">CN</el-tag>
                        <el-tooltip v-if="s.row.emailedAt" placement="top"
                            :content="'Emailed to ' + (s.row.emailedTo || 'the customer') + ' · ' + dateTime(s.row.emailedAt)">
                            <i class="el-icon-message io-mailed" />
                        </el-tooltip>
                    </div>
                    <!-- the vendor under the number: only when all vendors are listed -->
                    <div v-if="s.row.vendor && !query.vendor" class="io-vendor" :title="s.row.vendor">{{ s.row.vendor }}</div>
                </template>
            </el-table-column>
            <el-table-column prop="customerName" label="Customer" min-width="110" sortable="custom" show-overflow-tooltip>
                <template slot-scope="s">{{ s.row.customerName || '—' }}</template>
            </el-table-column>
            <el-table-column prop="invoiceDate" label="Date" width="98" sortable="custom">
                <template slot-scope="s">{{ dateStr(s.row) }}</template>
            </el-table-column>
            <el-table-column prop="lineItemCount" label="Items" width="58" align="right">
                <template slot-scope="s">{{ s.row.lineItemCount == null ? '—' : s.row.lineItemCount }}</template>
            </el-table-column>
            <el-table-column prop="totalAmount" label="Total" width="108" align="right" sortable="custom">
                <template slot-scope="s">
                    <span :class="{ neg: s.row.totalAmount < 0 }">{{ money(s.row.totalAmount) }}</span>
                </template>
            </el-table-column>
            <el-table-column prop="paidAmount" label="Paid" width="98" align="right" sortable="custom">
                <template slot-scope="s">{{ money(s.row.paidAmount) }}</template>
            </el-table-column>
            <el-table-column prop="balance" label="Balance" width="108" align="right" sortable="custom">
                <template slot-scope="s">
                    <span :class="{ neg: s.row.balance < 0, owing: s.row.balance > 0 }">{{ money(s.row.balance) }}</span>
                </template>
            </el-table-column>
            <el-table-column prop="status" label="Status" width="96" align="center">
                <template slot-scope="s"><el-tag size="mini" :type="statusTag(s.row.status)">{{ statusLabel(s.row.status) }}</el-tag></template>
            </el-table-column>
            <!-- The list rows already carry the linked dispatch record's
                 progress; clicking the tag opens the batches. -->
            <el-table-column label="Dispatch" width="128">
                <template slot-scope="s">
                    <div v-if="s.row.dispatchLinked || s.row.dispatchVia === 'pick'" class="io-disp"
                        :title="(s.row.dispatchDispatchedQty || 0) + ' / ' + (s.row.dispatchOrderedQty || 0) + ' units dispatched'"
                        @click="openDispatchStatus(s.row)">
                        <el-tag size="mini" class="io-disp-tag" :type="dispatchTag(s.row.dispatchStatus)">{{ dispatchLabel(s.row.dispatchStatus) }}</el-tag>
                        <!-- the units where the tag alone does not say them: part of it went out -->
                        <span v-if="s.row.dispatchStatus === 'partial' || s.row.dispatchStatus === 'closed'" class="io-disp-frac">{{ s.row.dispatchDispatchedQty || 0 }}/{{ s.row.dispatchOrderedQty || 0 }}</span>
                    </div>
                    <!-- No record yet: the column doubles as the way to
                         start one. Credit notes have nothing to dispatch,
                         so they get a dash instead. -->
                    <el-button v-else-if="s.row.status !== 'credit'" size="mini" type="text" icon="el-icon-plus"
                        class="io-disp-create" @click="openDispatchStatus(s.row)">Create</el-button>
                    <span v-else class="io-count">—</span>
                </template>
            </el-table-column>
            <el-table-column label="" width="178">
                <template slot-scope="s">
                    <!-- One line, each action in its own place so they line up
                         down the column. Dispatch actions live in the Dispatch
                         column, not here. -->
                    <div class="io-actions">
                        <el-button size="mini" type="text" @click="openDetail(s.row)">View Detail</el-button>
                        <!-- The pick sheet, with the order's barcode for the
                             PDA: only while there is something left to pick. -->
                        <span class="io-act-slot io-act-print">
                            <el-button v-if="canPrintPick(s.row)" size="mini" type="text" title="Print the pick sheet"
                                :loading="pickSheetLoading === s.row._id" @click="printPickSheet(s.row)">Print</el-button>
                        </span>
                        <!-- Delete (2026-12-31): an order made here with no
                             payment and nothing dispatched — the server
                             checks again. -->
                        <span class="io-act-slot io-act-del">
                            <el-button v-if="canDeleteRow(s.row)" size="mini" type="text" class="io-del-btn" title="Delete this order"
                                :loading="deletingOrder === s.row._id" @click="removeOrder(s.row)">Delete</el-button>
                        </span>
                    </div>
                </template>
            </el-table-column>
        </el-table>

        <div class="io-pager">
            <el-pagination background layout="total, sizes, prev, pager, next, jumper"
                :total="total" :page-size="query.pageSize" :page-sizes="[25, 50, 100, 200]"
                :current-page="query.page" @current-change="onPage" @size-change="onSize" />
        </div>

        <!-- Detail dialog — tabs Order | Dispatch (2026-12-30): the order's
             dispatch status and history live in its own detail. -->
        <el-dialog :visible.sync="detailVisible" :width="detailTab === 'dispatch' && orderDispatch ? '1120px' : '900px'" top="5vh" custom-class="io-detail-dlg" :before-close="closeDetail">
            <template slot="title">
                <span class="el-dialog__title">{{ detail ? detail.invoiceNumber : 'Order' }}</span>
                <!-- an ISO- number is the system's: it is never renamed (2026-12-30) -->
                <i v-if="detail && detail.numberLocked" class="el-icon-lock io-no-fixed"
                    title="Given by the system. It is the barcode on the pick sheet, so it never changes." />
                <el-button v-if="canCreate && detail && !detail.numberLocked" type="text" size="mini"
                    icon="el-icon-edit" class="io-inv-edit" :loading="invRenaming" title="Rename this number"
                    @click="editInvoiceNumber" />
                <span v-if="detail && detail.customNumber" class="io-cust-head" title="Custom order number">{{ detail.customNumber }}</span>
                <el-tag v-if="detail && detail.status" size="small" :type="statusTag(detail.status)" class="io-head-tag">{{ statusLabel(detail.status) }}</el-tag>
            </template>
            <div v-loading="detailLoading">
                <el-tabs v-if="detail" v-model="detailTab" class="io-detail-tabs" @tab-click="onDetailTab">
                <el-tab-pane label="Order" name="order">
                    <!-- The order's figures at a glance: money, then the dispatch
                         (a click on it opens the Dispatch tab). -->
                    <div class="io-figs">
                        <div class="io-fig">
                            <div class="io-fig-l">Total</div>
                            <div class="io-fig-v" :class="{ neg: detail.totalAmount < 0 }">{{ money(detail.totalAmount) }}</div>
                            <div class="io-fig-s">
                                <template v-if="detail.shippingCost > 0">incl. shipping {{ money(detail.shippingCost) }}</template>
                                <template v-else>{{ money(detail.subtotal) }} + GST {{ money(detail.tax) }}</template>
                            </div>
                        </div>
                        <div class="io-fig">
                            <div class="io-fig-l">Paid</div>
                            <div class="io-fig-v">{{ money(detail.paidAmount) }}</div>
                            <div class="io-fig-s">{{ detailPaidNote }}</div>
                        </div>
                        <div class="io-fig" :class="{ 'io-fig-owing': detail.balance > 0 }">
                            <div class="io-fig-l">Balance</div>
                            <div class="io-fig-v" :class="{ neg: detail.balance < 0 }">{{ money(detail.balance) }}</div>
                            <div class="io-fig-s">{{ detailBalanceNote }}</div>
                        </div>
                        <!-- A credit note has nothing to dispatch. -->
                        <div v-if="detail.status !== 'credit'" class="io-fig io-fig-link" title="Open the Dispatch tab" @click="showDispatchTab">
                            <div class="io-fig-l">Dispatch</div>
                            <template v-if="tracked">
                                <div class="io-fig-v">{{ detail.dispatchDispatchedQty || 0 }}<span class="io-fig-of"> / {{ detail.dispatchOrderedQty || 0 }} units</span></div>
                                <div class="io-fig-s">
                                    <el-tag size="mini" :type="dispatchTag(detail.dispatchStatus)">{{ dispatchLabel(detail.dispatchStatus) }}</el-tag>
                                    <span class="io-fig-go">History <i class="el-icon-arrow-right" /></span>
                                </div>
                            </template>
                            <template v-else>
                                <div class="io-fig-v io-fig-none">—</div>
                                <div class="io-fig-s">No record yet <span class="io-fig-go">Create <i class="el-icon-arrow-right" /></span></div>
                            </template>
                        </div>
                    </div>

                    <el-descriptions :column="(detail.status === 'credit' ? 4 : 5) + (detailDiscounted || canChangeDiscount ? 1 : 0)" size="small" direction="vertical" :colon="false" class="io-desc">
                        <el-descriptions-item label="Customer">{{ detail.customerName || '—' }}</el-descriptions-item>
                        <el-descriptions-item label="Company">{{ detail.vendor || '—' }}</el-descriptions-item>
                        <el-descriptions-item label="Invoice date">{{ dateStr(detail) }}</el-descriptions-item>
                        <el-descriptions-item label="Custom order #">
                            <span v-if="detail.customNumber" class="io-cust-val">{{ detail.customNumber }}</span>
                            <span v-else class="io-count">—</span>
                            <el-link v-if="canCreate" type="primary" :underline="false" class="io-disp-more"
                                :disabled="customNoSaving" @click="editCustomNumber">{{ detail.customNumber ? 'Change' : 'Add' }}</el-link>
                        </el-descriptions-item>
                        <!-- the order's payment terms: its customer's when it was made, changeable here -->
                        <el-descriptions-item v-if="detail.status !== 'credit'" label="Payment terms">
                            <span v-if="detail.paymentTermDays" class="io-cust-val io-terms-val">{{ detail.paymentTermDays }} days</span>
                            <span v-else class="io-count io-terms-val">—</span>
                            <el-dropdown v-if="canCreate && !detail.linesEditable" trigger="click" class="io-terms-dd" @command="setPaymentTerms">
                                <el-link type="primary" :underline="false" class="io-disp-more" :disabled="termsSaving">{{ detail.paymentTermDays ? 'Change' : 'Set' }}</el-link>
                                <el-dropdown-menu slot="dropdown">
                                    <el-dropdown-item v-for="d in termDays" :key="d" :command="d" :disabled="detail.paymentTermDays === d">{{ d }} days</el-dropdown-item>
                                    <el-dropdown-item command="" divided :disabled="!detail.paymentTermDays">No payment terms</el-dropdown-item>
                                </el-dropdown-menu>
                            </el-dropdown>
                        </el-descriptions-item>
                        <!-- the order's discount rate: its customer's when it was made, changeable while unpaid -->
                        <el-descriptions-item v-if="detailDiscounted || canChangeDiscount" label="Discount">
                            <span v-if="detail.discountPercent" class="io-cust-val io-terms-val">{{ detail.discountPercent }}%</span>
                            <span v-else-if="detailDiscounted" class="io-cust-val io-terms-val">Per line</span>
                            <span v-else class="io-count io-terms-val">—</span>
                            <el-link v-if="canChangeDiscount && !detail.linesEditable" type="primary" :underline="false" class="io-disp-more" :disabled="discSaving" @click="editDiscount">{{ detailDiscounted ? 'Change' : 'Set' }}</el-link>
                        </el-descriptions-item>
                        <el-descriptions-item v-if="detailEmails.length" label="Emailed" :span="6">
                            <div v-for="(l, i) in detailEmails" :key="i" class="io-mail-row">
                                <i class="el-icon-message io-mailed" /> {{ dateTime(l.at) }} · to {{ l.to }}<template v-if="l.cc">, cc {{ l.cc }}</template><span
                                    v-if="l.by" class="io-count"> · by {{ l.by }}</span>
                            </div>
                            <div v-if="detail.emailLog.length > detailEmails.length" class="io-count">
                                and {{ detail.emailLog.length - detailEmails.length }} earlier
                            </div>
                        </el-descriptions-item>
                    </el-descriptions>

                    <div class="io-sub">Line items <span v-if="detail.lineItems && detail.lineItems.length" class="io-count">({{ detail.lineItems.length }})</span>
                        <!-- made in the dashboard and not paid: lines, quantities
                             and prices can change (2026-12-30) -->
                        <el-button v-if="canCreate && detail.linesEditable" type="text" size="mini"
                            icon="el-icon-edit" class="io-price-btn" @click="openEditOrder">Edit order</el-button>
                        <!-- ordered and dispatched differ: the order brought to what went out (2026-12-31) -->
                        <el-button v-if="canMatchDispatched" type="text" size="mini" icon="el-icon-refresh" class="io-price-btn io-match-btn"
                            :loading="matchLoading" @click="openMatchDispatched">Update order to dispatched</el-button>
                        <!-- an unpaid order from InFlow: its line prices only (2026-12-18) -->
                        <el-button v-else-if="canCreate && canEditPrices && !detail.linesEditable" type="text" size="mini"
                            icon="el-icon-edit" class="io-price-btn" @click="openPriceEdit">Edit prices</el-button>
                        <el-tooltip v-else-if="detail.source === 'upload' && detail.linesLockReason" placement="top" :content="detail.linesLockReason">
                            <span class="io-lock-hint"><i class="el-icon-lock" /> Lines locked</span>
                        </el-tooltip>
                    </div>
                    <el-table :data="pagedLineItems" size="mini" border>
                        <!-- the description, with our SKU and the barcode under it (one column, user 2026-12-31) -->
                        <el-table-column label="Item" min-width="260">
                            <template slot-scope="s">
                                <div class="io-li-desc">{{ s.row.description }}</div>
                                <div v-if="s.row.imbSku || s.row.sku" class="io-li-sku io-li-codes">{{ [s.row.imbSku, s.row.sku].filter((v, i, a) => v && a.indexOf(v) === i).join(' · ') }}</div>
                            </template>
                        </el-table-column>
                        <!-- Qty and dispatched share a column: "3 / 5" is
                             dispatched over ordered, matched per line from
                             the linked dispatch record. Batch-level detail
                             is on the Dispatch tab. -->
                        <el-table-column :label="tracked ? 'Disp. / Qty' : 'Qty'" width="96" align="right">
                            <template slot-scope="s">
                                <template v-if="tracked">
                                    <span :class="Number(s.row.dispatchedQty) > 0 ? 'io-disp-done' : 'io-count'">{{ Number(s.row.dispatchedQty) || 0 }}</span>
                                    <span class="io-count"> / {{ s.row.quantity }}</span>
                                </template>
                                <template v-else>{{ s.row.quantity }}</template>
                            </template>
                        </el-table-column>
                        <el-table-column v-if="tracked" label="Remaining" width="92" align="right">
                            <template slot-scope="s">
                                <span :class="lineRemaining(s.row) > 0 ? 'io-disp-rem' : 'io-count'">
                                    {{ lineRemaining(s.row) }}
                                </span>
                            </template>
                        </el-table-column>
                        <el-table-column label="Unit price" width="94" align="right">
                            <template slot-scope="s">
                                <template>{{ money(s.row.unitPrice) }}</template>
                            </template>
                        </el-table-column>
                        <el-table-column v-if="detailDiscounted" label="Discount" width="78" align="right"><template slot-scope="s">{{ s.row.discount ? s.row.discount + '%' : '—' }}</template></el-table-column>
                        <el-table-column label="Subtotal" width="100" align="right"><template slot-scope="s">{{ money(s.row.subTotal) }}</template></el-table-column>
                    </el-table>
                    <el-pagination v-if="detail.lineItems && detail.lineItems.length > liPageSize"
                        small background layout="total, prev, pager, next"
                        :total="detail.lineItems.length" :page-size="liPageSize" :current-page="liPage"
                        @current-change="p => liPage = p" class="io-li-pager" />
                    <!-- an order with a shipping cost: how its total is made up -->
                    <div v-if="detail.shippingCost > 0" class="io-li-sum">
                        <span>Subtotal <b>{{ money(detail.subtotal) }}</b></span>
                        <span>Shipping <b>{{ money(detail.shippingCost) }}</b></span>
                        <span>GST <b>{{ money(detail.tax) }}</b></span>
                        <span>Total <b>{{ money(detail.totalAmount) }}</b></span>
                    </div>

                    <!-- the remark: the dashboard's own note, edited in place (2026-12-31) -->
                    <remark-section v-if="detail.lineItems" :key="'rk' + detail._id" :value="detail.remark || ''" :can-edit="canCreate" :save="saveOrderRemark" />


                    <!-- what was changed on the order after it was made -->
                    <template v-if="detailEdits.length">
                        <div class="io-sub">Changes <span class="io-count">({{ detail.lineEdits.length }})</span></div>
                        <div v-for="(e, i) in detailEdits" :key="'e' + i" class="io-edit-row">
                            <i class="el-icon-edit-outline" /> {{ dateTime(e.at) }}<span v-if="e.by" class="io-count"> · {{ e.by }}</span>
                            — {{ editSummary(e) }}<span v-if="e.totalAmount && e.totalAmount.from !== e.totalAmount.to" class="io-count">
                                · total {{ money(e.totalAmount.from) }} → {{ money(e.totalAmount.to) }}</span>
                        </div>
                        <div v-if="detail.lineEdits.length > detailEdits.length" class="io-count io-edit-more">
                            and {{ detail.lineEdits.length - detailEdits.length }} earlier
                        </div>
                    </template>
                </el-tab-pane>

                <!-- Payments: the order's payment history, in its own tab (user 2026-12-31).
                     The count goes in the label text (a label slot is drawn once). -->
                <el-tab-pane name="payments" :label="detail.payments && detail.payments.length ? 'Payments · ' + detail.payments.length : 'Payments'">
                    <div class="io-sub io-pay-head">Payments <span v-if="detail.payments && detail.payments.length" class="io-count">({{ detail.payments.length }})</span>
                        <!-- the same two actions as the list's ··· menu -->
                        <template v-if="canRecordPayment && detail.status !== 'credit' && detail.balance > 0">
                            <el-button type="text" size="mini" icon="el-icon-money"
                                class="io-price-btn" @click="openPayment(detail)">Record Payment</el-button>
                            <el-button type="text" size="mini" icon="el-icon-wallet"
                                class="io-price-btn io-pay-credit" @click="openApplyCredit(detail)">Apply Credit</el-button>
                        </template>
                    </div>
                    <el-table v-if="detail.payments && detail.payments.length" :data="detail.payments" size="mini" border>
                        <el-table-column label="Date" width="130"><template slot-scope="s">{{ dateOnly(s.row.date) }}</template></el-table-column>
                        <el-table-column label="Amount" width="130" align="right"><template slot-scope="s">{{ money(s.row.amount) }}</template></el-table-column>
                        <el-table-column label="Note" min-width="200" show-overflow-tooltip>
                            <template slot-scope="s">
                                <!-- paid with a credit note: the tag opens it (InFlow → Credit Notes) -->
                                <el-tag v-if="s.row.method === 'credit'" size="mini" type="warning" effect="plain"
                                    :class="{ 'io-cn-link': !!s.row.creditNoteId }" :title="s.row.creditNoteId ? 'Open this credit note' : ''"
                                    @click="openCreditNote(s.row)">Credit · {{ s.row.creditNoteNumber }}</el-tag>
                                <span v-else>{{ s.row.note }}</span>
                            </template>
                        </el-table-column>
                        <el-table-column label="" width="50" align="center">
                            <template slot-scope="s">
                                <el-button v-if="canRecordPayment" size="mini" type="text" class="io-del" icon="el-icon-delete" @click="deletePayment(s.row)" />
                            </template>
                        </el-table-column>
                    </el-table>
                    <div v-else class="io-empty">No payments recorded.</div>
                </el-tab-pane>

                <!-- Dispatch: status, what is left per line, and every batch
                     that went out (a pick on the PDA or a scan in Order
                     Dispatch). No record yet: make one from the order. -->
                <!-- the status goes in the label text: a label slot is drawn once
                     and would keep the previous order's status -->
                <el-tab-pane v-if="detail.status !== 'credit'" name="dispatch"
                    :label="tracked ? 'Dispatch · ' + dispatchLabel(detail.dispatchStatus) : 'Dispatch'">
                    <div v-loading="dispatchLoading" class="io-ds-body">
                        <template v-if="orderDispatch">
                            <div class="io-ds-head">
                                <el-tag size="mini" :type="dispatchTag(orderDispatch.dispatchStatus)">{{ dispatchLabel(orderDispatch.dispatchStatus) }}</el-tag>
                                <span class="io-ds-progress"><b>{{ orderDispatch.dispatchedQty }}</b> / {{ orderDispatch.orderedQty }} units dispatched</span>
                                <el-tag v-if="dispatchOver" size="mini" type="warning" effect="plain">{{ dispatchOver }} more than ordered</el-tag>
                                <span v-if="orderDispatch.invoiceNumber !== detail.invoiceNumber" class="io-ds-progress">· record {{ orderDispatch.invoiceNumber }}</span>
                                <span class="io-spacer" />
                                <!-- everything left goes out by hand, no stock deducted (2026-12-31) -->
                                <el-button v-if="canMatchDispatched" size="mini" icon="el-icon-refresh" :loading="matchLoading"
                                    @click="openMatchDispatched">Update order to dispatched</el-button>
                                <el-button v-if="canMarkDispatched" size="mini" icon="el-icon-check" :loading="markingDispatched"
                                    @click="markDispatched">Mark as dispatched</el-button>
                                <el-button v-if="canPrintPick(detail)" size="mini" icon="el-icon-printer"
                                    :loading="pickSheetLoading === detail._id" @click="printPickSheet(detail)">Print pick sheet</el-button>
                            </div>
                            <!-- the Order Dispatch work screen itself, for this order (merged in 2026-12-31):
                                 scan to a batch, recorded batches, packing lists, labels, close / reopen -->
                            <inflow-order-dispatch embedded :order-id="String(detail._id)" :key="'od' + detail._id" @changed="onDispatchChanged" />
                        </template>

                        <!-- ── No dispatch record and none needed (no barcode line,
                             2026-12-31): the order goes out through the picking
                             system — its pick records are shown here ── -->
                        <template v-else-if="dispatchLoaded && onPickPath">
                            <div class="io-ds-head">
                                <el-tag size="mini" :type="dispatchTag(detail.dispatchStatus)">{{ dispatchLabel(detail.dispatchStatus) }}</el-tag>
                                <span class="io-ds-progress"><b>{{ detail.dispatchDispatchedQty || 0 }}</b> / {{ detail.dispatchOrderedQty || 0 }} units dispatched</span>
                                <el-tag v-if="pickOver" size="mini" type="warning" effect="plain">{{ pickOver }} more than ordered</el-tag>
                                <span class="io-spacer" />
                                <el-button v-if="canMatchDispatched" size="mini" icon="el-icon-refresh" :loading="matchLoading"
                                    @click="openMatchDispatched">Update order to dispatched</el-button>
                                <el-button v-if="canMarkDispatched" size="mini" icon="el-icon-check" :loading="markingDispatched"
                                    @click="markDispatched">Mark as dispatched</el-button>
                                <el-button v-if="canPrintPick(detail)" size="mini" icon="el-icon-printer"
                                    :loading="pickSheetLoading === detail._id" @click="printPickSheet(detail)">Print pick sheet</el-button>
                            </div>
                            <div v-if="!orderPicks.length && !orderManual.length" class="io-ds-empty">
                                <div class="io-ds-empty-title">Not picked yet</div>
                            </div>
                            <div v-for="p in orderPicks" :key="'pk' + p._id" class="io-pk">
                                <div class="io-pk-head">
                                    <el-tag size="mini" effect="plain" :type="p.status === 'picking' ? 'warning' : 'success'">{{ p.status === 'picking' ? 'Picking now' : 'Pick record' }}</el-tag>
                                    <b>{{ p.picker || '—' }}</b>
                                    <span class="io-count">{{ dateTime(p.submittedAt || p.startedAt) }}</span>
                                    <span v-if="p.submits > 1" class="io-count">· picked {{ p.submits }} times</span>
                                    <span class="io-spacer" />
                                    <template v-if="p.zoho">
                                        <el-tag v-if="p.zoho.status === 'done'" size="mini" type="success" effect="plain">Stock deducted · {{ p.zoho.deducted }}</el-tag>
                                        <el-tag v-else-if="p.zoho.status === 'failed'" size="mini" type="danger" effect="plain" :title="p.zoho.error">Zoho failed</el-tag>
                                        <el-tag v-else size="mini" type="info" effect="plain" :title="p.zoho.message">Not deducted</el-tag>
                                    </template>
                                </div>
                                <el-table :data="p.lines" size="mini" border>
                                    <el-table-column label="Item" min-width="260">
                                        <template slot-scope="l">
                                            <div class="io-li-desc">{{ l.row.name || '—' }}<el-tag v-if="l.row.extra" size="mini" type="warning" effect="plain" class="io-pk-extra">Not on the order</el-tag></div>
                                            <div v-if="l.row.sku" class="io-li-sku io-li-codes">{{ l.row.sku }}</div>
                                        </template>
                                    </el-table-column>
                                    <el-table-column label="Location" width="120"><template slot-scope="l">{{ l.row.location || '—' }}</template></el-table-column>
                                    <el-table-column label="Ordered" width="84" align="right"><template slot-scope="l">{{ l.row.ordered == null ? '—' : l.row.ordered }}</template></el-table-column>
                                    <el-table-column label="Picked" width="84" align="right">
                                        <template slot-scope="l"><span :class="l.row.picked > 0 ? 'io-disp-done' : 'io-count'">{{ l.row.picked }}</span></template>
                                    </el-table-column>
                                    <el-table-column label="Short" width="180">
                                        <template slot-scope="l">
                                            <span v-if="l.row.short > 0" class="io-disp-rem">{{ l.row.short }}<span v-if="l.row.reason" class="io-count"> · {{ l.row.reason }}</span></span>
                                            <span v-else-if="l.row.over > 0" class="io-pk-over">{{ l.row.over }} more</span>
                                            <span v-else class="io-count">—</span>
                                        </template>
                                    </el-table-column>
                                </el-table>
                                <div v-if="p.zoho && p.zoho.skipped.length" class="io-pk-skip">
                                    Not deducted in Zoho: <span v-for="(k, i) in p.zoho.skipped" :key="'sk' + i">{{ i ? ', ' : '' }}{{ k.qty }} × {{ k.sku || k.name }} ({{ k.why }})</span>
                                </div>
                            </div>
                            <div v-for="m in orderManual" :key="'mn' + m.n" class="io-pk">
                                <div class="io-pk-head">
                                    <el-tag size="mini" type="warning" effect="plain">Manual</el-tag>
                                    <b>{{ m.by || '—' }}</b>
                                    <span class="io-count">{{ dateTime(m.at) }}</span>
                                    <span class="io-spacer" />
                                    <el-tag size="mini" type="info" effect="plain">Not deducted</el-tag>
                                </div>
                                <el-table :data="m.lines" size="mini" border>
                                    <el-table-column label="Item" min-width="260">
                                        <template slot-scope="l">
                                            <div class="io-li-desc">{{ l.row.description || '—' }}</div>
                                            <div v-if="l.row.imbSku" class="io-li-sku io-li-codes">{{ l.row.imbSku }}</div>
                                        </template>
                                    </el-table-column>
                                    <el-table-column label="Dispatched" width="110" align="right"><template slot-scope="l">{{ l.row.qty }}</template></el-table-column>
                                </el-table>
                            </div>
                        </template>

                        <!-- ── No record yet: create it from this order ── -->
                        <template v-else-if="dispatchLoaded">
                            <div class="io-skumap-hint">
                                This order has no dispatch record yet. Creating one makes it from the order's line items.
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
                                <el-button v-if="canCreate" type="primary" size="small" icon="el-icon-plus"
                                    :loading="creatingDispatch" :disabled="!createRows.length"
                                    @click="createDispatchFromOrder">Create Dispatch Record</el-button>
                            </div>
                        </template>
                    </div>
                </el-tab-pane>
                </el-tabs>
            </div>
            <span slot="footer">
                <!-- credit / payment actions: beside "Payments" above, and in the table's ··· menu -->
                <!-- only an order made here, and only while it has no payment and nothing dispatched (2026-12-30) -->
                <el-tooltip v-if="canCreate && detail && detail.madeHere" placement="top-start" :disabled="!!detail.canDelete" :content="detail.deleteBlock || ''">
                    <span class="io-del-wrap">
                        <el-button size="small" type="danger" plain icon="el-icon-delete" :disabled="!detail.canDelete" :loading="deletingOrder" @click="removeOrder">Delete</el-button>
                    </span>
                </el-tooltip>
                <!-- no InFlow PDF (hand-entered order): one is drawn from the order -->
                <template v-if="detail">
                    <el-button v-if="canEmailInvoice" size="small" icon="el-icon-message" @click="openEmailInvoice(detail)">Email Invoice</el-button>
                    <el-button size="small" icon="el-icon-document" :loading="pdfBuilding" @click="openPdf(detail)">View Invoice</el-button>
                </template>
                <el-button size="small" @click="closeDetail()">Close</el-button>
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
                        <span v-if="priceShipping">Shipping <b>{{ money(priceShipping) }}</b></span>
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
                        <el-table-column label="Company" min-width="140" show-overflow-tooltip><template slot-scope="s">{{ s.row.vendor || '—' }}</template></el-table-column>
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

        <!-- Invoice PDF preview -->
        <el-dialog :title="pdfOther ? pdfTitle : (pdfTitle || 'Invoice') + ' — Invoice PDF'" :visible.sync="pdfVisible" width="60%" top="7vh"
            append-to-body @closed="onPdfClosedAll">
            <div class="io-pdf-wrap">
                <iframe v-if="pdfUrl" :src="pdfUrl" class="io-pdf-frame" title="PDF preview" />
            </div>
            <span slot="footer">
                <template v-if="pdfOther">
                    <el-button size="small" icon="el-icon-printer" @click="printOtherPdf">Print</el-button>
                    <el-button size="small" type="primary" icon="el-icon-download" @click="downloadOtherPdf">Download</el-button>
                </template>
                <span v-if="pdfGenerated" class="io-pdf-note"><i class="el-icon-info" /> Made from the order — this order has no InFlow PDF</span>
                <el-link v-if="pdfUrl && !pdfOther" type="primary" :href="pdfUrl" target="_blank" rel="noopener" :underline="false" class="io-pdf-open"><i class="el-icon-top-right" /> Open in new tab</el-link>
                <el-button v-if="canCreate && pdfGenerated" size="small" icon="el-icon-edit-outline" @click="openInvoiceDetails">Invoice details</el-button>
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
                </div>
                <div class="io-invdet-hint">"Net 30" sets the due date 30 days after the invoice date. Saved for every order of this company and customer. A company's mobile and bank details are on InFlow → Company.</div>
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
                    <!-- The order number is the system's (2026-12-30): the next
                         ISO- number, shown here, taken when the order is saved.
                         It is never typed or changed — the warehouse scans it.
                         The user's own number goes in the custom number. -->
                    <el-form-item label="Order number">
                        <el-input :value="createOrderAutoNo || 'ISO- (next number)'" readonly class="io-up-no-fixed"
                            title="Given by the system when the order is saved. It can't be changed — it is the barcode the warehouse scans.">
                            <template slot="suffix"><span class="io-up-no-auto">Auto</span></template>
                        </el-input>
                    </el-form-item>
                    <el-form-item>
                        <span slot="label">Custom order number<span class="io-up-lbl-note">optional</span></span>
                        <el-input v-model="createOrderForm.customNumber" maxlength="60" clearable
                            placeholder="Your own number — e.g. the customer's PO" />
                    </el-form-item>
                    <el-form-item label="Order date">
                        <el-date-picker v-model="createOrderForm.invoiceDate" type="date"
                            format="dd/MM/yyyy" value-format="dd/MM/yyyy" :clearable="false" class="io-up-full" />
                    </el-form-item>
                    <el-form-item required>
                        <span slot="label">Company<span v-if="orderVendorNote" class="io-up-lbl-note">{{ orderVendorNote }}</span></span>
                        <el-select v-model="createOrderForm.vendor" filterable allow-create default-first-option
                            placeholder="Pick a company — or type a new name" class="io-up-full">
                            <el-option v-for="v in filters.vendorOptions" :key="v" :label="v" :value="v" />
                        </el-select>
                    </el-form-item>
                    <el-form-item required>
                        <span slot="label">Customer<el-link type="primary" :underline="false" class="io-up-lbl-link"
                            title="Add a customer with its phone, email, address, price list and default company"
                            @click.prevent="openNewCustomer"><i class="el-icon-plus" /> New customer</el-link></span>
                        <el-select v-model="createOrderForm.customerName" filterable allow-create default-first-option
                            placeholder="Pick a customer — or type a new name" class="io-up-full"
                            @change="onOrderCustomerChange">
                            <el-option v-for="c in filters.customers" :key="c" :label="c" :value="c" />
                        </el-select>
                    </el-form-item>
                    <!-- Payment terms (2026-12-31): the customer's own, changeable for this order -->
                    <el-form-item>
                        <span slot="label">Payment terms<span v-if="orderTermsNote" class="io-up-lbl-note">{{ orderTermsNote }}</span></span>
                        <el-select v-model="createOrderForm.paymentTermDays" clearable placeholder="No payment terms" class="io-up-full io-up-terms">
                            <el-option v-for="d in termDays" :key="d" :label="d + ' days'" :value="d" />
                        </el-select>
                    </el-form-item>
                </div>
                <!-- The customer's price list (InFlow → Customer) fills the
                     Unit Price of each line whose SKU is picked. -->
                <div v-if="String(createOrderForm.customerName || '').trim()" class="io-up-pl-hint">
                    <template v-if="orderCustomerIsNew">
                        <i class="el-icon-user" /> <b>{{ String(createOrderForm.customerName).trim() }}</b> is a new customer —
                        it is added with just its name when the order is created.
                        <el-link type="primary" :underline="false" class="io-up-hint-link" @click="openNewCustomer">Add its details now</el-link>
                    </template>
                    <template v-else-if="createOrderPriceList">
                        <i class="el-icon-price-tag" /> Price list <b>{{ createOrderPriceList.label }}</b> —
                        a picked SKU gets its {{ createOrderPriceList.label }} price (ex GST); you can still type over it.
                    </template>
                    <template v-else-if="!createOrderPricesLoading">
                        <i class="el-icon-info" /> This customer has no price list — type the prices, or set one on InFlow → Customer.
                    </template>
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
                            <el-input v-model="s.row.description" type="textarea" :autosize="{ minRows: 1, maxRows: 6 }" resize="none" placeholder="Item description" class="io-up-desc"
                                :class="{ 'io-up-bad': lineBad(s.row) && !lineHasName(s.row) }" />
                        </template>
                    </el-table-column>
                    <el-table-column label="Qty" width="110" align="center">
                        <template slot-scope="s">
                            <qty-stepper v-model="s.row.quantity" class="io-up-num"
                                :bad="lineBad(s.row) && !(lineNum(s.row.quantity) > 0)"
                                @input="s.row.fileSubTotal = null" />
                        </template>
                    </el-table-column>
                    <el-table-column label="Unit Price" width="100" align="right">
                        <template slot-scope="s">
                            <el-input v-model="s.row.unitPrice" size="mini" inputmode="decimal" placeholder="0.00" class="io-up-num"
                                :class="{ 'io-up-auto': isListPrice(s.row) }"
                                :title="isListPrice(s.row) ? s.row.autoPriceList + ' price' : ''"
                                @input="s.row.fileSubTotal = null" @keyup.enter.native="onLinePriceEnter(s.$index)" />
                        </template>
                    </el-table-column>
                    <!-- the line's own discount; the box in the totals sets every line at once -->
                    <el-table-column label="Disc %" width="76" align="right">
                        <template slot-scope="s">
                            <el-input v-model="s.row.discount" size="mini" inputmode="decimal" placeholder="0" class="io-up-num io-up-linedisc"
                                :class="{ 'io-up-bad': lineDiscBad(s.row) }" @focus="$event.target.select()" />
                        </template>
                    </el-table-column>
                    <el-table-column label="Sub total" width="100" align="right">
                        <template slot-scope="s">
                            <span :class="{ 'io-dim': lineBlank(s.row) }">{{ money(lineNet(s.row)) }}</span>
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
                    <span class="io-dim">— or drop an .xlsx / .csv item list here</span>
                </div>
            </div>
            <div v-if="createOrderBadRows" class="io-up-warn">
                <i class="el-icon-warning-outline" /> {{ createOrderBadRows }} line{{ createOrderBadRows === 1 ? ' needs' : 's need' }}
                a description (or barcode / SKU) and a quantity above 0 — fill {{ createOrderBadRows === 1 ? 'it' : 'them' }} in or remove {{ createOrderBadRows === 1 ? 'it' : 'them' }}.
            </div>

            <div class="io-up-foot">
                <div class="io-up-left">
                <!-- the order's remark: the dashboard's own note (2026-12-31) -->
                <div class="io-up-remark">
                    <div class="io-up-remark-l">Remark</div>
                    <el-input v-model="createOrderForm.remark" type="textarea" :rows="2" maxlength="2000" resize="none" />
                </div>
                </div>
                <!-- Invoice-style totals column. -->
                <div class="io-up-totals">
                    <!-- one rate for every line (the customer's own to start with); each line's own is in its Disc % box -->
                    <div class="io-up-tot-row">
                        <span>Discount</span>
                        <span class="io-disc">
                            <span v-if="createOrderDiscountAmount" class="io-disc-amt">−{{ money(createOrderDiscountAmount) }}</span>
                            <el-input v-model="createOrderAllRate" size="mini" class="io-disc-input" :class="{ 'io-price-bad': createOrderDiscBad }"
                                :placeholder="createOrderRatesMixed ? 'Mixed' : '0'" title="Sets this rate on every line" @focus="$event.target.select()">
                                <template slot="append">%</template>
                            </el-input>
                        </span>
                    </div>
                    <div class="io-up-tot-row"><span>Subtotal</span><span>{{ money(createOrderSubtotal) }}</span></div>
                    <!-- shipping cost, ex GST like the prices (2026-12-31) -->
                    <div class="io-up-tot-row">
                        <span>Shipping</span>
                        <el-input v-model="createOrderForm.shippingCost" size="mini" class="io-ship-input" :class="{ 'io-price-bad': createOrderShipBad }"
                            placeholder="0.00" @focus="$event.target.select()">
                            <template slot="prepend">$</template>
                        </el-input>
                    </div>
                    <div class="io-up-tot-row">
                        <el-checkbox v-model="createOrderForm.includeTax" class="io-up-gst-check">GST (10%)</el-checkbox>
                        <span :class="{ 'io-dim': !createOrderForm.includeTax }">{{ money(createOrderTax) }}</span>
                    </div>
                    <div class="io-up-tot-row io-up-grand"><span>Total</span><span>{{ money(createOrderTotal) }}</span></div>
                </div>
            </div>
            <span slot="footer">
                <el-button size="small" @click="createOrderVisible = false">Cancel</el-button>
                <el-button type="primary" size="small" :loading="createOrderSaving"
                    :disabled="!canSubmitCreateOrder" @click="submitCreateOrder">Create Order</el-button>
            </span>
        </el-dialog>

        <!-- Edit a dashboard-made order: lines, quantities, prices, shipping -->

        <edit-order-dialog :visible.sync="editOrderVisible" :order="detail" :fetch-sku="fetchSkuSuggestions"
            :match-dispatched="editMatch" :extras="editExtras" @saved="onOrderEdited" />

        <!-- Email an order's invoice to the customer, from its vendor's account -->
        <email-invoice-dialog :visible.sync="emailVisible" :order="emailOrder" @sent="onInvoiceEmailed" />

        <!-- New customer, from New Order's Customer box -->
        <new-customer-dialog :visible.sync="newCustomerVisible" :name="newCustomerName"
            :vendor-options="filters.vendorOptions" :general-vendor="filters.defaultVendor"
            @created="onCustomerCreated" />
    </div>
</template>

<script>
import { getInflowOrderPicks, markInflowOrderDispatched, getInflowOrders, getInflowOrder, deleteInflowOrder, updateInflowOrderRemark, createInflowOrder, getInflowNextOrderNumber, updateInflowCustomNumber, updateInflowPaymentTerms, updateInflowOrderDiscount, recordInflowPayment, deleteInflowPayment, getInflowFilters, getInflowOrderCredits, getInflowOrderDispatch, getInflowOrderPickSheet, resolveInflowSkuMap, createInflowDispatchUpload, updateInflowInvoiceNumber, updateInflowInvoiceDetails, updateInflowOrderPrices, getInflowCustomerPrices } from '@/api/inflow'
import invoicePdfMixin from './invoicePdfMixin'
import { inflowInvoiceNumberText } from '@/utils/inflowInvoicePdf'
import NewCustomerDialog from './components/NewCustomerDialog'
import EmailInvoiceDialog from './components/EmailInvoiceDialog'
import EditOrderDialog from './components/EditOrderDialog'
import QtyStepper from './components/QtyStepper'
import RemarkSection from './components/RemarkSection'
import InflowOrderDispatch from './orderDispatch'
import { buildPackingListPdf, packingListFileName } from '@/utils/dispatchPackingListPdf'
import { buildPickSheetPdf, pickSheetFileName } from '@/utils/orderPickSheetPdf'
import { editSummary, NEW_QTY, shipNum, shipBad, PAYMENT_TERM_DAYS, discNum, discBad, discText, lineTotal, commonRate, ratesMixed, setAllRates } from '@/utils/inflowOrderLines'
import { searchProducts } from '@/api/zoho/products/product'

export default {
    name: 'InflowSalesOrders',
    components: { NewCustomerDialog, EmailInvoiceDialog, EditOrderDialog, QtyStepper, RemarkSection, InflowOrderDispatch },
    // no InFlow PDF → an invoice drawn from the order (./invoicePdfMixin)
    mixins: [invoicePdfMixin],
    data() {
        return {
            loading: false,
            rows: [],
            total: 0,
            // per-status counts under the other filters (null until a server
            // that sends them has answered)
            statusCounts: null,
            // the vendor heading was changed by hand (the default no longer applies)
            vendorPicked: false,
            // defaultVendor / customerVendors: the vendor New Order starts with
            filters: { customers: [], vendors: [], vendorOptions: [], defaultVendor: '', customerVendors: {}, customerTerms: {}, customerDiscounts: {} },
            // payment terms, in days; the ones New Order filled in by itself
            termDays: PAYMENT_TERM_DAYS, termsSaving: false, createOrderAutoTerms: '', discSaving: false, createOrderAutoDiscount: '',
            dateRange: [],
            query: {
                page: 1, pageSize: 25,
                // type 'invoice': credit notes are on their own page
                search: '', customer: '', vendor: '', status: '', type: 'invoice',
                dateFrom: '', dateTo: '', sort: 'invoiceDate', order: 'desc'
            },
            detailVisible: false, detail: null, detailLoading: false, invRenaming: false, customNoSaving: false,
            // the detail's tab (order | dispatch) and its Edit order dialog
            detailTab: 'order', editOrderVisible: false, editMatch: false, editExtras: [], matchLoading: false, markingDispatched: false,
            // Email Invoice (the order it is for)
            emailVisible: false, emailOrder: null,
            // Edit prices dialog (unpaid orders, 2026-12-18)
            priceVisible: false, priceSaving: false, priceRows: [], priceIncludeTax: true,
            liPage: 1, liPageSize: 10,
            payVisible: false, payOrder: null, paying: false,
            payForm: { amount: null, date: this.today(), note: '' },
            creditVisible: false, creditOrder: null, applying: false,
            credits: [], creditsLoading: false, creditApply: {}, creditDate: this.today(),
            pdfVisible: false, pdfUrl: '', pdfTitle: '',
            // a preview that is not the invoice: { build, fileName } (packing list)
            pdfOther: null,
            pickSheetLoading: '',
            deletingOrder: false,
            // the generated invoice's parties, being edited
            invDetailVisible: false, invDetailSaving: false,
            invDetail: { vendorName: '', customerName: '', vendor: {}, customer: {} },
            // The detail's Dispatch tab: the order's record (null = none yet),
            // plus the "create from this order" working rows.
            dispatchLoading: false, dispatchLoaded: false, orderDispatch: null, orderPicks: [], orderManual: [],
            createRows: [], createLoading: false, creatingDispatch: false,
            // Upload Order dialog — create a sales order from a spreadsheet.
            createOrderVisible: false, createOrderSaving: false, createOrderDragging: false,
            createOrderForm: { customNumber: '', vendor: '', customerName: '', invoiceDate: '', includeTax: true, shippingCost: '', remark: '', paymentTermDays: '', discountPercent: '' },
            createOrderRows: [], createOrderSkipped: 0, createOrderFileName: '',
            // The suggested (next ISO-) order number, and the supplier the
            // form itself put in — both stay "auto" until typed over.
            createOrderAutoNo: '', createOrderAutoVendor: '',
            // New customer from New Order (the name typed in its Customer box)
            newCustomerVisible: false, newCustomerName: '', filtersLoaded: false,
            // The picked customer's price list ({ key, label } or null)
            createOrderPriceList: null, createOrderPricesLoading: false
        }
    },
    watch: {
        // a line filled in gets an empty one under it, ready to type (user 2026-12-31)
        createOrderNeedsLine(v) { if (v && this.createOrderVisible) this.createOrderRows.push(this.newOrderLine()) }
    },
    computed: {
        // What this user may do, as conditions in the template — not v-hasPermi:
        // that directive takes its element out of the page by itself, and a
        // neighbour drawn later "before" it then fails (the dialog kept the
        // previous order's content for a view-only user, 2026-12-30). holdsPerm
        // mirrors the directive's matcher.
        canCreate() { return this.holdsPerm('inflow:order:create') },
        canRecordPayment() { return this.holdsPerm('inflow:order:payment') },
        // Emailing an invoice: whoever makes orders or records their payments.
        canEmailInvoice() { return this.holdsPerm('inflow:order:create') || this.holdsPerm('inflow:order:payment') },
        // The status tabs over the table. '' = every order.
        statusTabs() {
            const c = this.statusCounts
            const tab = (key, label, value) => ({ key, label, value, count: c ? Number(c[key]) || 0 : null })
            return [
                tab('all', 'All', ''),
                tab('unpaid', 'Unpaid', 'unpaid'),
                tab('partial', 'Partial', 'partial'),
                tab('paid', 'Paid', 'paid')
            ]
        },
        // Something in the filter row is set (the status tab is not a filter
        // of that row).
        hasFilters() {
            const q = this.query
            return !!(String(q.search || '').trim() || q.customer || q.dateFrom || q.dateTo)
        },
        // The vendors the heading offers: those with orders, and the default one.
        vendorChoices() {
            const list = (this.filters.vendors || []).slice()
            for (const v of [this.filters.defaultVendor, this.query.vendor]) if (v && list.indexOf(v) === -1) list.push(v)
            return list.sort((a, b) => a.localeCompare(b))
        },
        // The small line under "Paid" and "Balance" in the order detail.
        detailPaidNote() {
            const o = this.detail
            if (!o) return ''
            // a credit note: what was applied to orders lowers its "paid"
            if (o.status === 'credit') return Number(o.paidAmount) < 0 ? 'applied to orders' : 'nothing applied yet'
            const n = (o.payments || []).length
            return n ? n + ' payment' + (n === 1 ? '' : 's') : 'no payments yet'
        },
        detailBalanceNote() {
            const o = this.detail
            if (!o) return ''
            if (o.status === 'credit') return Number(o.balance) < 0 ? 'credit left' : 'fully used'
            return Number(o.balance) > 0 ? 'still to pay' : 'paid in full'
        },
        // The order's emails in its detail, newest first (three at most).
        detailEmails() {
            const log = this.detail && Array.isArray(this.detail.emailLog) ? this.detail.emailLog : []
            return log.slice(-3).reverse()
        },
        // What was changed on the order since it was made, newest first (five at most).
        detailEdits() {
            const log = this.detail && Array.isArray(this.detail.lineEdits) ? this.detail.lineEdits : []
            return log.slice(-5).reverse()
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
        // something is dispatched and some line's quantity is not what went out
        canMatchDispatched() {
            const d = this.detail
            if (!d || !this.canCreate || !d.linesEditable || !this.tracked) return false
            const items = d.lineItems || []
            return items.some(li => Number(li.dispatchedQty) > 0) && items.some(li => (Number(li.dispatchedQty) || 0) !== (Number(li.quantity) || 0))
        },
        // no dispatch record and none needed: the order goes out through picking
        onPickPath() { return !!(this.detail && this.detail.dispatchVia === 'pick') },
        // the order's dispatch is followed, by a record or by its picks
        tracked() { return !!(this.detail && (this.detail.dispatchLinked || this.detail.dispatchVia === 'pick')) },
        pickOver() {
            const d = this.detail
            return ((d && d.lineItems) || []).reduce((s, li) => s + Math.max(0, (Number(li.dispatchedQty) || 0) - (Number(li.quantity) || 0)), 0)
        },
        // units the warehouse sent out above the ordered quantities
        dispatchOver() {
            const d = this.orderDispatch
            return ((d && d.lineItems) || []).reduce((s, li) => s + Math.max(0, (Number(li.dispatchedQty) || 0) - (Number(li.quantity) || 0)), 0)
        },
        canEditPrices() {
            const o = this.detail
            return !!o && o.status === 'unpaid' && !(o.payments || []).length && !(Number(o.totalAmount) < 0)
        },
        // the open order's dispatch record still has units to go, and is not closed
        canMarkDispatched() {
            const d = this.orderDispatch
            if (!d && this.onPickPath) return this.canCreate && (this.detail.lineItems || []).some(li => this.lineRemaining(li) > 0)
            return this.canCreate && !!d && d.dispatchStatus !== 'closed' && (d.lineItems || []).some(li => this.lineRemaining(li) > 0)
        },
        // some line of the open order has a discount
        detailDiscounted() {
            const o = this.detail
            return !!o && (Number(o.discountPercent) > 0 || (o.source === 'upload' && (o.lineItems || []).some(l => Number(l.discount) > 0)))
        },
        // a dashboard-made order with no payment: its discount rate can change
        canChangeDiscount() {
            const o = this.detail
            return !!o && this.canCreate && o.source === 'upload' && o.status === 'unpaid' && !(o.payments || []).length && !(Number(o.totalAmount) < 0)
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
        // the order's shipping cost: not changed here, but part of the sums
        priceShipping() { return this.detail ? shipNum(this.detail.shippingCost) : 0 },
        priceTax() {
            return this.priceIncludeTax ? this.round2((this.priceSubtotal + this.priceShipping) * 0.1) : 0
        },
        priceTotal() {
            return this.round2(this.priceSubtotal + this.priceShipping + this.priceTax)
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
        // the last line has something in it: an empty one is added under it
        createOrderNeedsLine() {
            const rows = this.createOrderRows
            return !rows.length || !this.lineBlank(rows[rows.length - 1])
        },
        createOrderQty() {
            return this.createOrderValidRows.reduce((s, r) => s + this.lineNum(r.quantity), 0)
        },
        // the lines before discount
        createOrderGross() {
            return this.round2(this.createOrderValidRows.reduce((s, r) => s + this.lineSub(r), 0))
        },
        // The one box that sets a rate on every line. It shows the rate the
        // lines share; createOrderForm.discountPercent is what a new line starts with.
        createOrderAllRate: {
            get() { return commonRate(this.createOrderRateRows) },
            set(v) { this.createOrderForm.discountPercent = v; setAllRates(this.createOrderRows, v) }
        },
        // the filled lines stand in for commonRate's own "blank" test (these rows have no key)
        createOrderRateRows() { return this.createOrderRows.map(r => ({ key: this.lineBlank(r) ? '' : 'x', discount: r.discount })) },
        createOrderRatesMixed() { return ratesMixed(this.createOrderRateRows) },
        createOrderDiscount() { return this.createOrderRatesMixed ? 0 : discNum(this.createOrderAllRate) },
        createOrderDiscBad() { return this.createOrderRows.some(r => this.lineDiscBad(r)) },
        // …and after it: each line less its own rate, as the server counts them
        createOrderSubtotal() {
            return this.round2(this.createOrderValidRows.reduce((s, r) => s + this.lineNet(r), 0))
        },
        createOrderDiscountAmount() { return this.round2(this.createOrderGross - this.createOrderSubtotal) },
        // the shipping cost, ex GST (an empty box = none)
        createOrderShipping() { return shipNum(this.createOrderForm.shippingCost) },
        createOrderShipBad() { return shipBad(this.createOrderForm.shippingCost) },
        // GST is 10% of lines + shipping when included; the checkbox turns it
        // off entirely for tax-free orders.
        createOrderTax() {
            return this.createOrderForm.includeTax ? this.round2((this.createOrderSubtotal + this.createOrderShipping) * 0.1) : 0
        },
        createOrderTotal() {
            return this.round2(this.createOrderSubtotal + this.createOrderShipping + this.createOrderTax)
        },
        // The Customer box holds a name that is not a customer yet.
        orderCustomerIsNew() {
            const name = String(this.createOrderForm.customerName || '').trim().toLowerCase()
            return !!name && this.filtersLoaded && !this.filters.customers.some(c => String(c).toLowerCase() === name)
        },
        // Why the supplier is filled in, while it is still the form's choice.
        orderVendorNote() {
            const f = this.createOrderForm
            const cur = String(f.vendor || '').trim()
            if (!cur || cur !== this.createOrderAutoVendor) return ''
            const key = String(f.customerName || '').trim().toLowerCase()
            return key && (this.filters.customerVendors || {})[key] === cur ? 'this customer\'s default' : ''
        },
        // Why the payment terms are filled in, while they are still the form's choice.
        orderTermsNote() {
            const f = this.createOrderForm
            return f.paymentTermDays && f.paymentTermDays === this.createOrderAutoTerms ? 'this customer\'s terms' : ''
        },
        canSubmitCreateOrder() {
            const f = this.createOrderForm
            return !!(String(f.vendor || '').trim() &&
                String(f.customerName || '').trim() && this.createOrderValidRows.length && !this.createOrderBadRows && !this.createOrderShipBad && !this.createOrderDiscBad)
        }
    },
    created() {
        if (this.$route.query.customer) this.query.customer = String(this.$route.query.customer)
        // The list starts on the default vendor (E N F), so it waits for the
        // vendors. A link to one customer's orders shows all vendors.
        this.loadFilters().then(() => {
            if (!this.vendorPicked && !this.query.customer) this.query.vendor = this.filters.defaultVendor || ''
            this.load()
        })
        this.maybeOpenFromQuery()
    },
    // Keep-alive: deep links (?open=<orderId>, e.g. from the Order Dispatch
    // page) must also work when the page is revisited, not just on first load.
    // Coming back also reads the list again: orders are made and dispatched
    // on other pages meanwhile. Told by "was left", not by a first-activation
    // flag — the first page after a reload is cached without an activation.
    deactivated() {
        this.wasAway = true
    },
    activated() {
        if (this.wasAway) { this.wasAway = false; this.load() }
        this.maybeOpenFromQuery()
    },
    methods: {
        async loadFilters() {
            try {
                const r = await getInflowFilters()
                if (r && r.success) {
                    this.filters = {
                        customers: r.customers || [], vendors: r.vendors || [], vendorOptions: r.vendorOptions || r.vendors || [],
                        defaultVendor: r.defaultVendor || '', customerVendors: r.customerVendors || {},
                        customerTerms: r.customerTerms || {},
                        customerDiscounts: r.customerDiscounts || {}
                    }
                    this.filtersLoaded = true
                }
            } catch (e) { /* non-fatal */ }
        },
        async load() {
            this.loading = true
            try {
                const r = await getInflowOrders(this.query)
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.rows = r.rows || []
                this.total = r.total || 0
                this.statusCounts = r.statusCounts || null
            } catch (e) {
                this.$message.error(this.msg(e, 'Failed to load sales orders'))
            } finally {
                this.loading = false
            }
        },
        reload() { this.query.page = 1; this.load() },
        pickVendor(v) {
            this.vendorPicked = true
            if (v === this.query.vendor) return
            this.query.vendor = v
            this.reload()
        },
        // An order's number as the list shows it: ISO-10003-(ref), like its PDF.
        orderNoText(row) { return inflowInvoiceNumberText(row) },
        // a status tab: '' = all
        setStatus(v) {
            if (this.query.status === v) return
            this.query.status = v
            this.reload()
        },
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
            Object.assign(this.query, { search: '', customer: '', status: '', type: 'invoice', dateFrom: '', dateTo: '', page: 1 })
            this.load()
        },
        // ?open=<orderId> opens that order's detail dialog directly (used by
        // the Order Dispatch page's invoice links). Applied once, then
        // stripped from the URL.
        maybeOpenFromQuery() {
            const q = this.$route.query || {}
            // ?new=1 (Order Dispatch → New Order): the New Order form
            if (q.new) {
                this.$router.replace({ query: {} })
                if (this.holdsPerm('inflow:order:create')) this.openCreateOrder()
                return
            }
            if (!q.open) return
            this.$router.replace({ query: {} })
            this.openDetail({ _id: String(q.open) }, q.tab === 'dispatch' ? 'dispatch' : 'order')
        },
        async openDetail(row, tab) {
            this.detailVisible = true
            this.detail = row
            this.detailTab = tab === 'payments' ? 'payments' : tab === 'dispatch' && row.status !== 'credit' ? 'dispatch' : 'order'
            this.liPage = 1
            this.orderDispatch = null
            this.dispatchLoaded = false
            this.createRows = []
            this.detailLoading = true
            try {
                const r = await getInflowOrder(row._id)
                // a credit note (an old link, the Customer page): its own page shows it
                if (r && r.success && r.order && r.order.status === 'credit') {
                    this.goCreditNote(r.order._id)
                    return
                }
                if (r && r.success) this.detail = r.order
            } catch (e) {
                this.$message.error(this.msg(e, 'Failed to load order'))
            } finally {
                this.detailLoading = false
            }
            if (this.detailTab === 'dispatch') this.loadOrderDispatch()
        },
        // Credit notes live on InFlow → Credit Notes.
        goCreditNote(id) {
            if (!id) return
            this.detailVisible = false
            this.$router.push({ path: '/inflow/creditNotes', query: { open: String(id) } })
        },
        openCreditNote(payment) {
            if (payment && payment.creditNoteId) this.goCreditNote(payment.creditNoteId)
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
        // The order's custom number (2026-12-30): the user's own number,
        // optional, changed at any time. Blank removes it.
        async editCustomNumber() {
            if (!this.detail || this.customNoSaving) return
            const order = this.detail
            let value
            try {
                const r = await this.$prompt(
                    'Your own number for this order — a customer PO, a supplier reference. Leave it blank to remove it.',
                    `Custom order number — ${order.invoiceNumber}`, {
                        confirmButtonText: 'Save',
                        cancelButtonText: 'Cancel',
                        inputValue: order.customNumber || '',
                        inputPlaceholder: 'Optional',
                        inputValidator: v => String(v || '').trim().length <= 60 || '60 characters at most'
                    })
                value = String(r.value || '').replace(/\s+/g, ' ').trim()
            } catch (e) {
                return // cancelled
            }
            if (value === (order.customNumber || '')) return
            this.customNoSaving = true
            try {
                const r = await updateInflowCustomNumber(order._id, value)
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.$set(order, 'customNumber', r.customNumber || '')
                const row = this.rows.find(x => x._id === order._id)
                if (row) this.$set(row, 'customNumber', r.customNumber || '')
                const same = r.sameCustomNumber || []
                if (r.customNumber && same.length) {
                    this.$message({
                        type: 'warning', duration: 9000, showClose: true,
                        message: `Saved. ${r.customNumber} is also the custom number of ${same.join(', ')}.`
                    })
                } else {
                    this.$message.success(r.customNumber ? `Custom order number set to ${r.customNumber}` : 'Custom order number removed')
                }
            } catch (e) {
                // a refused save is reported by the request layer
                if (!(e && (e.isAxiosError || typeof e === 'string'))) this.$message.error(this.msg(e, 'Failed to save the custom number'))
            } finally {
                this.customNoSaving = false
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
            this.priceIncludeTax = Number(o.tax) !== 0 || !(Number(o.subtotal) + shipNum(o.shippingCost))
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
            return this.priceChangedRow(r) ? lineTotal(r.quantity, this.round2(this.priceNum(r)), (this.detail || {}).discountPercent) : r.subFrom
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
                customer: { billingAddress: c.billingAddress || '', shippingAddress: c.shippingAddress || '', contact: c.contact || '', phone: c.phone || '' }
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
        // Save the open order's remark ('' removes it) → the saved text.
        async saveOrderRemark(text) {
            const order = this.detail
            const r = await updateInflowOrderRemark(order._id, text)
            if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
            this.$set(order, 'remark', r.remark || '')
            const row = this.rows.find(x => x._id === order._id)
            if (row) this.$set(row, 'remark', r.remark || '')
            return r.remark || ''
        },
        // Delete an order made here — no payment recorded, nothing dispatched
        // (the server checks both again).
        // Would Delete do anything for this row? (What the list knows: the
        // server still checks payments, dispatch and picks.)
        canDeleteRow(row) {
            return !!row && this.canCreate && row.source === 'upload' && row.status === 'unpaid' &&
                !(Number(row.paidAmount) > 0) && !(Number(row.dispatchDispatchedQty) > 0)
        },
        // From the order window (no argument) or from a row of the list.
        async removeOrder(row) {
            const fromRow = !!(row && row._id)
            const d = fromRow ? row : this.detail
            if (!d || this.deletingOrder) return
            if (fromRow ? !this.canDeleteRow(d) : !d.canDelete) return
            const what = ` — ${this.money(d.totalAmount)}`
            try {
                await this.$confirm(
                    `Delete order ${d.invoiceNumber}${what} for ${d.customerName}? This can't be undone.`,
                    'Delete order', { confirmButtonText: 'Delete', cancelButtonText: 'Cancel', type: 'warning', confirmButtonClass: 'el-button--danger' })
            } catch (e) { return }
            this.deletingOrder = fromRow ? d._id : true
            try {
                const r = await deleteInflowOrder(d._id)
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.$message.success(`Order ${d.invoiceNumber} deleted`)
                if (!fromRow || (this.detail && this.detail._id === d._id)) this.detailVisible = false
                this.load()
            } catch (e) {
                // a refused request is already shown by the request layer
                if (!(e && (e.isAxiosError || typeof e === 'string'))) this.$message.error(this.msg(e, 'Failed to delete the order'))
                // it may have changed meanwhile (a payment, a pick): show it as it is now
                if (!fromRow && this.detailVisible) this.openDetail(d, this.detailTab)
                this.load()
            } finally {
                this.deletingOrder = false
            }
        },
        holdsPerm(perm) {
            const perms = (this.$store && this.$store.getters && this.$store.getters.permissions) || []
            const r = perm.split(':')
            return perms.some(p => {
                if (p === '*:*:*' || p === perm) return true
                const g = String(p).split(':')
                if (g.length !== r.length) return false
                return g.every((seg, i) => seg === '*' || seg === r[i])
            })
        },
        // ── Email Invoice ──
        openEmailInvoice(row) {
            if (!row || !row._id) return
            this.emailOrder = row
            this.emailVisible = true
        },
        // sent: the list and the open detail show it without a reload
        onInvoiceEmailed({ id, entry }) {
            const row = this.rows.find(r => r._id === id)
            if (row) {
                this.$set(row, 'emailedAt', entry.at)
                this.$set(row, 'emailedTo', entry.to)
            }
            if (this.detail && this.detail._id === id) {
                this.$set(this.detail, 'emailLog', (this.detail.emailLog || []).concat(entry))
                this.$set(this.detail, 'emailedAt', entry.at)
                this.$set(this.detail, 'emailedTo', entry.to)
            }
        },
        dateTime(v) {
            const d = new Date(v)
            if (!v || isNaN(d)) return ''
            return d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' }) + ', ' +
                d.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' })
        },
        // ── Dispatch tab of the order detail ──
        // The Dispatch tag (or "Create") in the list: the order's detail,
        // opened on its Dispatch tab. The record itself lives on the Order
        // Dispatch page.
        openDispatchStatus(row) {
            this.openDetail(row, 'dispatch')
        },
        showDispatchTab() {
            this.detailTab = 'dispatch'
            this.onDetailTab()
        },
        onDetailTab() {
            if (this.detailTab === 'dispatch' && !this.dispatchLoaded && !this.dispatchLoading) this.loadOrderDispatch()
        },
        // Something was done in the Dispatch tab's work screen: the figures
        // above it and the list follow (the work screen itself is left alone).
        async onDispatchChanged() {
            const o = this.detail
            if (!o || !o._id) return
            try {
                const r = await getInflowOrderDispatch(o._id)
                if (r && r.success !== false && this.detail && String(this.detail._id) === String(o._id) && r.dispatch) {
                    this.orderDispatch = r.dispatch
                    this.$set(this.detail, 'dispatchStatus', r.dispatch.dispatchStatus)
                }
            } catch (e) { /* the next open shows it */ }
            this.load()
        },
        // The whole order out by hand: no picking, no stock deducted in Zoho.
        markDispatched() {
            const order = this.detail
            const d = this.orderDispatch
            if (!order || (!d && !this.onPickPath) || this.markingDispatched) return
            const left = ((d || order).lineItems || []).reduce((s, li) => s + this.lineRemaining(li), 0)
            this.$confirm(`Mark ${order.invoiceNumber} as dispatched? ${left} unit${left === 1 ? '' : 's'} will be recorded as dispatched and no stock is deducted in Zoho.`, 'Mark as dispatched', {
                confirmButtonText: 'Mark as dispatched', cancelButtonText: 'Cancel', type: 'warning'
            }).then(async () => {
                this.markingDispatched = true
                try {
                    const r = await markInflowOrderDispatched(order._id)
                    if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                    this.$message.success(`${order.invoiceNumber} marked as dispatched — ${r.units} unit${r.units === 1 ? '' : 's'}, no stock deducted`)
                    this.openDetail(order, 'dispatch')
                    this.load()
                } catch (e) {
                    if (!(e && (e.isAxiosError || typeof e === 'string'))) this.$message.error(this.msg(e, 'Failed to mark the order as dispatched'))
                } finally {
                    this.markingDispatched = false
                }
            }).catch(() => {})
        },
        async loadOrderDispatch() {
            const o = this.detail
            if (!o || !o._id) return
            this.dispatchLoading = true
            let loaded = false
            try {
                const r = await getInflowOrderDispatch(o._id)
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                // another order was opened meanwhile: that one's load wins
                if (!this.detail || String(this.detail._id) !== String(o._id)) return
                this.orderDispatch = r.dispatch || null
                // on the pick path: its pick records and marks by hand
                this.orderPicks = []
                this.orderManual = []
                if (!this.orderDispatch && o.dispatchVia === 'pick') {
                    const p = await getInflowOrderPicks(o._id)
                    if (!this.detail || String(this.detail._id) !== String(o._id)) return
                    if (p && p.success !== false) { this.orderPicks = p.picks || []; this.orderManual = p.manual || [] }
                }
                this.dispatchLoaded = loaded = true
            } catch (e) {
                this.$message.error(this.msg(e, 'Failed to load dispatch status'))
            } finally {
                this.dispatchLoading = false
            }
            if (loaded && !this.orderDispatch && !this.onPickPath) this.buildCreateRows(this.detail)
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
            const order = this.detail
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
                // the row and the detail show it without waiting for the list
                const row = this.rows.find(x => String(x._id) === String(order._id))
                if (row) this.$set(row, 'dispatchLinked', true)
                this.openDetail(order, 'dispatch')
                this.load()
            } catch (e) {
                if (!(e && (e.isAxiosError || typeof e === 'string'))) this.$message.error(this.msg(e, 'Failed to create dispatch record'))
            } finally {
                this.creatingDispatch = false
            }
        },
        goDispatchPage(rec) {
            this.detailVisible = false
            this.$router.push({ path: '/inflow/orderDispatch', query: { search: (rec && rec.invoiceNumber) || '' } })
        },
        // One batch's packing list, in the page's PDF preview.
        openBatchPackingList(batch) {
            const d = this.orderDispatch
            if (!d || !batch) return
            const rec = { invoiceNumber: d.invoiceNumber, customerName: d.customerName || (this.detail && this.detail.customerName) || '', recordType: 'manual' }
            this.showOtherPdf(
                () => buildPackingListPdf({ record: rec, batch }),
                packingListFileName(rec, batch),
                `Packing List — ${rec.invoiceNumber} · Batch #${batch.batchNo}`
            )
        },
        // Print (2026-12-30): the order's pick sheet — its lines left to pick in
        // shelf order and the order number as a barcode for the PDA. Offered
        // for a dispatch record made from its order (a pick of those becomes
        // a batch) that still has something to pick.
        canPrintPick(row) {
            return !!row && ((row.dispatchLinked === true && row.dispatchFromOrder === true) || row.dispatchVia === 'pick') &&
                (row.dispatchStatus === 'pending' || row.dispatchStatus === 'partial')
        },
        async printPickSheet(row) {
            const id = row && row._id
            if (!id || this.pickSheetLoading) return
            this.pickSheetLoading = id
            try {
                const r = await getInflowOrderPickSheet(id)
                if (!r || r.success === false || !r.sheet) throw new Error((r && r.message) || 'Failed to load the pick sheet')
                const sheet = r.sheet
                if (!(sheet.totals && sheet.totals.toPick > 0)) {
                    this.$message.info(`Everything on ${sheet.invoiceNumber} is already dispatched — nothing to pick`)
                    return
                }
                this.showOtherPdf(() => buildPickSheetPdf(sheet), pickSheetFileName(sheet), `Pick Sheet — ${sheet.invoiceNumber}`)
            } catch (e) {
                // a refused request is already reported by the request layer
                if (!(e && (e.isAxiosError || typeof e === 'string'))) this.$message.error((e && e.message) || 'Failed to load the pick sheet')
            } finally {
                this.pickSheetLoading = ''
            }
        },
        // A PDF that is not the invoice (packing list, pick sheet), shown in
        // the same preview dialog with its own Print / Download.
        showOtherPdf(build, fileName, title) {
            this.releasePdfUrl()
            this.pdfGenerated = null
            this.pdfOther = { build, fileName }
            this.pdfUrl = build().output('bloburl')
            this.pdfTitle = title
            this.pdfVisible = true
        },
        printOtherPdf() {
            if (!this.pdfOther) return
            const doc = this.pdfOther.build()
            doc.autoPrint()
            if (!window.open(doc.output('bloburl'))) this.$message.warning('Pop-up blocked — use Download instead.')
        },
        downloadOtherPdf() {
            if (this.pdfOther) this.pdfOther.build().save(this.pdfOther.fileName)
        },
        onPdfClosedAll() {
            this.onPdfClosed()
            this.pdfOther = null
        },
        // ── Edit order (dashboard-made, no payment yet) ──
        openEditOrder() {
            this.editMatch = false
            this.editExtras = []
            if (this.detail && this.detail.linesEditable) this.editOrderVisible = true
        },
        // The Edit order window, opened with the lines already at what was
        // dispatched and the items picked that are not on the order added —
        // to look over and save.
        async openMatchDispatched() {
            const o = this.detail
            if (!o || !this.canMatchDispatched || this.matchLoading) return
            this.matchLoading = true
            try {
                const r = await getInflowOrderPicks(o._id)
                if (!this.detail || String(this.detail._id) !== String(o._id)) return
                const bySku = new Map()
                for (const p of (r && r.picks) || []) {
                    if (p.status === 'picking') continue
                    for (const l of p.lines || []) {
                        if (!l.extra || !(Number(l.picked) > 0)) continue
                        const k = l.sku || l.name
                        const cur = bySku.get(k) || { sku: l.sku || '', name: l.name || '', qty: 0 }
                        cur.qty += Number(l.picked)
                        bySku.set(k, cur)
                    }
                }
                this.editExtras = [...bySku.values()]
                this.editMatch = true
                this.editOrderVisible = true
            } catch (e) {
                if (!(e && (e.isAxiosError || typeof e === 'string'))) this.$message.error(this.msg(e, 'Failed to load the picks'))
            } finally {
                this.matchLoading = false
            }
        },
        closeDetail() { this.detailVisible = false },
        onOrderEdited(r) {
            const o = this.detail
            if (r && r.termsOnly) {
                this.$message.success(r.paymentTermDays ? `Payment terms: ${r.paymentTermDays} days` : 'Payment terms removed')
            } else if (r && r.changed === false) {
                this.$message.info('Nothing changed')
            } else if (r) {
                const bits = [`Order saved — total ${this.money(r.totalAmount)}`]
                if (r.dispatch && r.dispatch.changed) bits.push('dispatch record updated')
                this.$message.success(bits.join(' · '))
                if (r.dispatch && r.dispatch.error) {
                    this.$message({ type: 'warning', duration: 9000, showClose: true, message: 'The order is saved, but its dispatch record could not be updated: ' + r.dispatch.error })
                }
            }
            if (o) this.openDetail(o, this.detailTab)
            this.load()
        },
        editSummary,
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
                customNumber: '', vendor: '', customerName: '',
                invoiceDate: `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`,
                includeTax: true,
                shippingCost: '', remark: '', paymentTermDays: '', discountPercent: ''
            }
            this.createOrderAutoTerms = ''
            this.createOrderAutoDiscount = ''
            this.createOrderRows = [this.newOrderLine()]
            this.createOrderSkipped = 0
            this.createOrderFileName = ''
            this.createOrderPriceList = null
            this.createOrderAutoNo = ''
            this.createOrderAutoVendor = ''
            this.createOrderVisible = true
            if (this.$refs.createOrderFile) this.$refs.createOrderFile.value = ''
            this.loadNextOrderNo()
            // the supplier it starts with — again once the lists are fresh
            this.applyDefaultVendor()
            this.loadFilters().then(() => { if (this.createOrderVisible) { this.applyDefaultVendor(); this.applyDefaultTerms() } })
        },
        // The next ISO- number, shown in the Order number box (a look: it is
        // taken when the order is saved).
        async loadNextOrderNo() {
            try {
                const r = await getInflowNextOrderNumber()
                if (!r || !r.success || !r.number || !this.createOrderVisible) return
                this.createOrderAutoNo = r.number
            } catch (e) { /* the box shows no number: the order is still numbered when saved */ }
        },
        // The company New Order starts with (user 2026-12-31): the one being
        // viewed in the page heading; a customer with a company of their own
        // (InFlow → Customer) switches to it. On "All companies" it is the one
        // marked Default. A company picked by hand is left alone.
        applyDefaultVendor() {
            const f = this.createOrderForm
            const cur = String(f.vendor || '').trim()
            if (cur && cur !== this.createOrderAutoVendor) return
            const key = String(f.customerName || '').trim().toLowerCase()
            const v = (key && (this.filters.customerVendors || {})[key]) || this.query.vendor || this.filters.defaultVendor || ''
            f.vendor = v
            this.createOrderAutoVendor = v
        },
        // The payment terms New Order starts with: the customer's own (InFlow →
        // Customer). Terms picked by hand are left alone.
        applyDefaultTerms() {
            this.applyDefaultDiscount()
            const f = this.createOrderForm
            const cur = f.paymentTermDays || ''
            if (cur !== this.createOrderAutoTerms) return
            const key = String(f.customerName || '').trim().toLowerCase()
            const d = (key && (this.filters.customerTerms || {})[key]) || ''
            f.paymentTermDays = d
            this.createOrderAutoTerms = d
        },
        // The discount New Order starts with: the customer's own rate. One typed
        // by hand is left alone.
        applyDefaultDiscount() {
            const f = this.createOrderForm
            if (String(f.discountPercent || '') !== this.createOrderAutoDiscount) return
            const key = String(f.customerName || '').trim().toLowerCase()
            const d = discText(key && (this.filters.customerDiscounts || {})[key])
            // lines still at the rate filled in before follow; one typed by hand stays
            const was = this.createOrderAutoDiscount
            this.createOrderRows.forEach(r => { if (String(r.discount || '') === was) r.discount = d })
            f.discountPercent = d
            this.createOrderAutoDiscount = d
        },
        // Change this order's discount rate; the customer's stays.
        editDiscount() {
            const order = this.detail
            if (!order || this.discSaving) return
            this.$prompt('Discount for every line of this order (%)', 'Discount', {
                inputValue: discText(order.discountPercent), inputPlaceholder: '0',
                inputValidator: v => !discBad(v) || 'A percentage from 0 to 100',
                confirmButtonText: 'Save', cancelButtonText: 'Cancel'
            }).then(async ({ value }) => {
                this.discSaving = true
                try {
                    const r = await updateInflowOrderDiscount(order._id, discNum(value))
                    if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                    if (r.changed === false) { this.$message.info('Nothing changed'); return }
                    this.$message.success(r.discountPercent ? `Discount ${r.discountPercent}% — total ${this.money(r.totalAmount)}` : `Discount removed — total ${this.money(r.totalAmount)}`)
                    this.openDetail(order, this.detailTab)
                    this.load()
                } catch (e) {
                    if (!(e && (e.isAxiosError || typeof e === 'string'))) this.$message.error(this.msg(e, 'Failed to change the discount'))
                } finally {
                    this.discSaving = false
                }
            }).catch(() => {})
        },
        // Change this order's payment terms ('' = none); the customer's stay.
        async setPaymentTerms(days) {
            const order = this.detail
            if (!order || this.termsSaving) return
            this.termsSaving = true
            try {
                const r = await updateInflowPaymentTerms(order._id, days)
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.$set(order, 'paymentTermDays', r.paymentTermDays || null)
                const row = this.rows.find(x => x._id === order._id)
                if (row) this.$set(row, 'paymentTermDays', r.paymentTermDays || null)
                this.$message.success(r.paymentTermDays ? `Payment terms: ${r.paymentTermDays} days` : 'Payment terms removed')
            } catch (e) {
                if (!(e && (e.isAxiosError || typeof e === 'string'))) this.$message.error(this.msg(e, 'Failed to save the payment terms'))
            } finally {
                this.termsSaving = false
            }
        },
        // One editable line. quantity / unitPrice hold what was typed — a
        // new line starts with a quantity of 1 (user 2026-12-30);
        // fileSubTotal is an imported file's own sub total, kept until the
        // line's quantity or price is edited.
        newOrderLine(v = {}) {
            return {
                sku: v.sku || '', imbSku: v.imbSku || '', itemNo: v.itemNo || '', description: v.description || '',
                quantity: v.quantity == null ? NEW_QTY : v.quantity,
                unitPrice: v.unitPrice == null ? '' : v.unitPrice,
                fileSubTotal: v.fileSubTotal == null ? null : v.fileSubTotal,
                // its own discount rate, as typed: starts at the rate set for all lines
                discount: v.discount == null ? String((this.createOrderForm || {}).discountPercent || '') : v.discount,
                // The price-list price put in Unit Price, while it is untouched
                autoPrice: null, autoPriceList: ''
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
            else this.fillListPrices([row], true)
        },
        // ── Price list (the customer's, set on InFlow → Customer) ──
        // A line's Unit Price is the list's when its SKU is picked, and again
        // for every line when the customer changes — but only while the price
        // is blank or still the one the list put there: a typed price stays.
        isListPrice(row) {
            const v = String(row.unitPrice == null ? '' : row.unitPrice).trim()
            return row.autoPrice != null && v === row.autoPrice
        },
        priceIsFree(row) {
            return !String(row.unitPrice == null ? '' : row.unitPrice).trim() || this.isListPrice(row)
        },
        onOrderCustomerChange() {
            this.applyDefaultVendor()
            this.applyDefaultTerms()
            this.fillListPrices(null, false)
        },
        // ── New customer, without leaving New Order ──
        // A name typed in the Customer box that is not a customer yet goes
        // into the form.
        openNewCustomer() {
            this.newCustomerName = this.orderCustomerIsNew ? String(this.createOrderForm.customerName).trim() : ''
            this.newCustomerVisible = true
        },
        // Saved: the customer joins the list and becomes the order's customer
        // (its default vendor and price list then apply like any customer's).
        onCustomerCreated(c) {
            const name = c && c.name
            if (!name) return
            const customers = this.filters.customers.filter(x => String(x).toLowerCase() !== name.toLowerCase()).concat(name)
                .sort((a, b) => String(a).localeCompare(String(b)))
            const customerVendors = { ...this.filters.customerVendors }
            if (c.defaultVendor) customerVendors[name.toLowerCase()] = c.defaultVendor
            const customerTerms = { ...this.filters.customerTerms }
            if (c.paymentTermDays) customerTerms[name.toLowerCase()] = c.paymentTermDays
            const customerDiscounts = { ...this.filters.customerDiscounts }
            if (c.discountPercent) customerDiscounts[name.toLowerCase()] = c.discountPercent
            this.filters = { ...this.filters, customers, customerVendors, customerTerms, customerDiscounts }
            if (!this.createOrderVisible) return
            this.createOrderForm.customerName = name
            this.onOrderCustomerChange()
        },
        async fillListPrices(rows, warn) {
            const name = String(this.createOrderForm.customerName || '').trim()
            const targets = (rows || this.createOrderRows).filter(r => String(r.imbSku || '').trim() && this.priceIsFree(r))
            const clear = (r) => {
                if (this.isListPrice(r)) { r.unitPrice = ''; r.fileSubTotal = null }
                r.autoPrice = null; r.autoPriceList = ''
            }
            if (!name) {
                this.createOrderPriceList = null
                targets.forEach(clear)
                return
            }
            // A picked SKU on a line whose price was typed: nothing to fill.
            if (rows && !targets.length && this.createOrderPriceList !== null) return
            const skus = [...new Set(targets.map(r => String(r.imbSku).trim()))]
            if (!rows) this.createOrderPricesLoading = true
            try {
                const r = await getInflowCustomerPrices(name, skus)
                // The customer was changed again meanwhile: that call wins.
                if (String(this.createOrderForm.customerName || '').trim() !== name) return
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                const list = r.priceList || null
                this.createOrderPriceList = list
                const missing = []
                for (const row of targets) {
                    if (!this.priceIsFree(row)) continue // typed over while loading
                    const p = list && r.prices ? r.prices[String(row.imbSku).trim()] : null
                    if (p != null) {
                        row.unitPrice = Number(p).toFixed(2)
                        row.autoPrice = row.unitPrice
                        row.autoPriceList = list.label
                        row.fileSubTotal = null
                    } else {
                        clear(row)
                        if (list) missing.push(String(row.imbSku).trim())
                    }
                }
                if (warn && missing.length) {
                    this.$message.warning(`SKU ${missing.join(', ')} has no ${list.label} price — type the price.`)
                }
            } catch (e) {
                if (String(this.createOrderForm.customerName || '').trim() === name) {
                    this.$message.error(this.msg(e, 'Could not load the customer\'s price list'))
                }
            } finally {
                if (!rows && String(this.createOrderForm.customerName || '').trim() === name) this.createOrderPricesLoading = false
            }
        },
        // Nothing typed in it: the quantity a new line starts with (1) is
        // not something typed.
        lineBlank(r) {
            const q = String(r.quantity == null ? '' : r.quantity).trim()
            return !this.lineHasName(r) && (!q || q === NEW_QTY) &&
                !String(r.unitPrice == null ? '' : r.unitPrice).trim()
        },
        lineBad(r) { return !this.lineBlank(r) && !(this.lineHasName(r) && this.lineNum(r.quantity) > 0) },
        lineDiscBad(r) { return !this.lineBlank(r) && discBad(r.discount) },
        // a line after its own discount (lineSub = before it)
        lineNet(r) {
            const d = discNum(r.discount)
            return d ? lineTotal(this.lineNum(r.quantity), this.round2(this.lineNum(r.unitPrice)), d) : this.lineSub(r)
        },
        lineSub(r) {
            return r.fileSubTotal != null ? r.fileSubTotal : this.round2(this.lineNum(r.quantity) * this.lineNum(r.unitPrice))
        },
        addOrderLine(focus) {
            this.createOrderRows.push(this.newOrderLine())
            if (focus) this.focusLastLine()
        },
        // Enter in the last line's Unit Price starts the next line.
        // Enter in a Unit Price: on to the next line (the empty one under the last)
        onLinePriceEnter(index) {
            if (index === this.createOrderRows.length - 1) { this.addOrderLine(true); return }
            this.$nextTick(() => {
                const t = this.$refs.createOrderTable
                const el = t && t.$el ? t.$el.querySelectorAll('.io-up-desc textarea')[index + 1] : null
                if (el) el.focus()
            })
        },
        focusLastLine() {
            this.$nextTick(() => {
                const t = this.$refs.createOrderTable
                const inputs = t && t.$el ? t.$el.querySelectorAll('.io-up-desc textarea') : []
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
                // the number the box showed — the next one is taken now
                const shownNo = this.createOrderAutoNo
                const r = await createInflowOrder({
                    // the user's own number for the order (optional)
                    customNumber: String(f.customNumber || '').replace(/\s+/g, ' ').trim(),
                    vendor: String(f.vendor || '').trim(),
                    customerName: String(f.customerName || '').trim(),
                    invoiceDate: f.invoiceDate || undefined,
                    shippingCost: this.createOrderShipping,
                    // '' = no terms for this order (sent always: the form already holds the customer's)
                    paymentTermDays: f.paymentTermDays || '',
                    // likewise the discount rate (0 = none for this order)
                    discountPercent: this.createOrderDiscount,
                    tax: this.createOrderTax,
                    remark: String(f.remark || '').trim(),
                    lineItems: this.createOrderValidRows.map(r => ({
                        sku: String(r.sku || '').trim(),
                        imbSku: String(r.imbSku || '').trim(),
                        itemNo: String(r.itemNo || '').trim(),
                        description: String(r.description || '').trim(),
                        quantity: this.lineNum(r.quantity),
                        unitPrice: this.round2(this.lineNum(r.unitPrice)),
                        discount: discNum(r.discount),
                        subTotal: this.lineNet(r)
                    }))
                })
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                const bits = [`Order ${r.invoiceNumber} created — ${r.lines} line items, ${this.money(r.totalAmount)}`]
                if (r.mapped) bits.push(`${r.mapped} line${r.mapped === 1 ? '' : 's'} SKU-mapped`)
                if (r.dispatchId) bits.push('dispatch record made')
                // Someone else saved an order meanwhile: this one got the
                // number after the one the box showed — say so, and longer.
                const moved = !!(shownNo && r.invoiceNumber && r.invoiceNumber !== shownNo)
                this.$message({
                    type: 'success',
                    message: bits.join(', ') + (moved ? `. ${shownNo} was taken by another order in the meantime, so this one is ${r.invoiceNumber}.` : ''),
                    duration: moved ? 9000 : 3000,
                    showClose: moved
                })
                // allowed, but worth knowing: other orders carry the same custom number
                if (r.customNumber && r.sameCustomNumber && r.sameCustomNumber.length) {
                    this.$message({
                        type: 'warning', duration: 9000, showClose: true,
                        message: `Custom number ${r.customNumber} is also on ${r.sameCustomNumber.join(', ')}.`
                    })
                }
                // the order stands, but its dispatch record could not be made
                if (r.dispatchError) {
                    this.$message({
                        type: 'warning', duration: 9000, showClose: true,
                        message: `Order ${r.invoiceNumber} is saved, but its dispatch record could not be made — use Create in its Dispatch column.`
                    })
                }
                this.createOrderVisible = false
                this.reload()
                // A typed-in supplier/customer should appear in the pickers.
                this.loadFilters()
            } catch (e) {
                // A refused save (e.g. the number is already used) is reported
                // by the request layer; only other failures are reported here.
                if (!(e && (e.isAxiosError || typeof e === 'string'))) {
                    this.$message.error(this.msg(e, 'Failed to create the sales order'))
                }
                // the suggested number may have moved on meanwhile
                if (this.createOrderVisible) this.loadNextOrderNo()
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
.io-vhead { display: flex; align-items: center; margin-bottom: 10px; }
.io-vhead-name { font-size: 18px; font-weight: 600; color: #303133; line-height: 28px; cursor: pointer; outline: none; &:hover { color: #1890ff; } }
.io-vhead-arrow { font-size: 14px; margin-left: 8px; color: #909399; }
.io-filters { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 10px; }
.f-search { width: 350px; }
.f-sel-w { width: 170px; }
.f-date { width: 240px; }
.io-spacer { flex: 1; }
.io-reset { padding-left: 4px; padding-right: 4px; color: #909399; &:hover { color: #1890ff; } }
.io-pager { margin-top: 10px; text-align: right; }
// Status tabs on top of the table
.io-bar {
    display: flex; align-items: center; flex-wrap: wrap; column-gap: 16px;
    min-height: 40px; padding: 0 14px 0 4px;
    border: 1px solid #ebeef5; border-bottom: none; border-radius: 6px 6px 0 0; background: #fff;
}
.io-tabs { display: flex; align-items: stretch; }
.io-tab {
    appearance: none; border: none; background: none; font: inherit; cursor: pointer;
    display: inline-flex; align-items: center; gap: 6px;
    height: 40px; padding: 0 12px; margin-bottom: -1px;
    font-size: 13px; color: #606266; white-space: nowrap;
    border-bottom: 2px solid transparent; transition: color .15s, border-color .15s;
    &:hover { color: #1890ff; }
    &:focus { outline: none; }
    &:focus-visible { box-shadow: inset 0 0 0 2px #bae0ff; border-radius: 4px; }
    &.is-empty { color: #b1b5bd; }
    &.is-active { color: #1890ff; font-weight: 600; border-bottom-color: #1890ff; }
}
.io-tab-n {
    min-width: 18px; padding: 0 6px; border-radius: 9px;
    font-size: 11px; font-weight: 500; line-height: 18px; text-align: center;
    background: #f0f2f5; color: #909399;
}
// the statuses that wait for someone carry their colour while they hold orders
.io-tab-unpaid:not(.is-empty) .io-tab-n { background: #fef0f0; color: #f56c6c; }
.io-tab-partial:not(.is-empty) .io-tab-n { background: #fdf6ec; color: #e6a23c; }
.io-tab.is-empty .io-tab-n { background: #f5f6f8; color: #c0c4cc; }
.io-cn-link { cursor: pointer; &:hover { border-color: #e6a23c; } }
.io-table { border-radius: 0 0 6px 6px; }
.io-cn { margin-left: 6px; }
.io-mailed { color: #67C23A; margin-left: 6px; font-size: 13px; }
.io-mail-row { line-height: 1.7; word-break: break-word; .io-mailed { margin-left: 0; margin-right: 4px; } }
.io-inv { line-height: 1.3; }
.io-vendor { font-size: 11px; color: #909399; line-height: 1.3; margin-top: 1px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.neg { color: #67C23A; }
.owing { color: #E6A23C; font-weight: 600; }
.io-desc {
    margin-bottom: 2px;
    ::v-deep .el-descriptions-item__label { padding-bottom: 2px; font-size: 12px; color: #909399; font-weight: normal; }
    ::v-deep .el-descriptions-item__content { padding-bottom: 8px; color: #303133; word-break: break-word; }
    ::v-deep .el-descriptions-item__cell { vertical-align: top; }
}
// Order detail: the figures strip (Total / Paid / Balance / Dispatch)
.io-figs { display: flex; gap: 10px; margin-bottom: 14px; }
.io-fig {
    flex: 1 1 0; min-width: 0; padding: 10px 14px 9px;
    border: 1px solid #ebeef5; border-radius: 6px; background: #fafbfc;
}
.io-fig-l { font-size: 12px; color: #909399; }
.io-fig-v { margin-top: 2px; font-size: 20px; line-height: 28px; font-weight: 600; color: #303133; font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.io-fig-v.neg { color: #67c23a; }
.io-fig-of { font-size: 13px; font-weight: normal; color: #909399; }
.io-fig-none { color: #c0c4cc; }
.io-fig-s { margin-top: 2px; min-height: 20px; font-size: 12px; line-height: 20px; color: #909399; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.io-fig-owing { border-color: #f5dab1; background: #fdf9f1; .io-fig-v { color: #e6a23c; } }
.io-fig-link { cursor: pointer; transition: border-color .15s, background .15s; &:hover { border-color: #a3d3ff; background: #f5faff; } }
.io-fig-go { margin-left: 6px; color: #1890ff; i { font-size: 11px; } }
.io-head-tag { margin-left: 10px; vertical-align: middle; }
.io-pay-credit { margin-right: 14px; }
.io-sub { font-weight: 600; font-size: 13px; color: #303133; margin: 14px 0 6px; }
.io-count { color: #909399; font-weight: normal; }
.io-empty { color: #909399; font-size: 12px; }
.io-payinfo { font-size: 13px; color: #606266; margin-bottom: 12px; }
.io-credit { color: #67C23A; font-weight: 600; }
.io-pay-head { margin-top: 4px; }
.io-li-desc { color: #303133; line-height: 1.3; white-space: pre-line; }
.io-li-code { color: #303133; font-family: Menlo, Consolas, monospace; font-size: 12px; line-height: 1.4; }
.io-li-codes { font-family: Menlo, Consolas, monospace; }
.io-up-desc ::v-deep .el-textarea__inner { padding: 4px 8px; font-size: 12px; line-height: 18px; min-height: 28px !important; font-family: inherit; }
.io-li-sku { font-size: 12px; color: #909399; line-height: 1.3; margin-top: 1px; }
.io-li-pager { margin-top: 8px; text-align: right; }
.io-li-sum { display: flex; justify-content: flex-end; gap: 18px; margin-top: 8px; font-size: 13px; color: #606266; b { color: #303133; } }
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
/* the order's custom number: in the list, the detail title and the detail table */
.io-cust-head { margin-left: 10px; padding: 1px 7px; border-radius: 3px; background: #f4f4f5; color: #606266; font-size: 12px; vertical-align: middle; }
.io-cust-val { font-weight: 600; }
.io-terms-dd { vertical-align: baseline; }
.io-no-fixed { margin-left: 8px; font-size: 13px; color: #c0c4cc; cursor: help; vertical-align: middle; }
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
.io-disp-tag { cursor: pointer; }
// list: the dispatch tag with its units beside it
.io-disp { display: inline-flex; align-items: center; gap: 6px; cursor: pointer; white-space: nowrap; }
.io-disp-frac { font-size: 12px; color: #909399; font-variant-numeric: tabular-nums; }
.io-disp:hover .io-disp-frac { color: #1890ff; }
.io-disp-create { padding: 2px 0; }
.io-disp-units { margin-left: 8px; }
.io-disp-done { color: #67c23a; font-weight: 600; }
.io-disp-rem { color: #e6a23c; font-weight: 600; }
.io-disp-more { margin-left: 10px; font-size: 12px; vertical-align: baseline; }
// Order detail: tabs Order | Dispatch
.io-detail-tabs { margin-top: -18px; ::v-deep .el-tabs__header { margin-bottom: 12px; } }
.io-lock-hint { float: right; font-size: 12px; font-weight: normal; color: #c0c4cc; cursor: help; }
.io-edit-row { font-size: 12px; color: #606266; line-height: 1.8; i { color: #909399; margin-right: 4px; } }
.io-edit-more { font-size: 12px; }
.io-ds-body { min-height: 160px; }
.io-ds-closed { margin: 8px 0 0; font-size: 12px; color: #909399; i { margin-right: 4px; } }
.io-ds-nosku { color: #e6a23c; }
.io-batch-extras { margin: 6px 12px 4px; font-size: 12px; color: #606266; b { color: #e6a23c; font-weight: 600; } }
// Row actions on one line; Print and ··· keep their own place, so the
// column reads straight down whichever of them a row has.
.io-actions {
    display: flex; align-items: center; gap: 8px; white-space: nowrap;
    .el-button { margin-left: 0; padding: 2px 0; }
}
.io-act-slot { display: inline-flex; justify-content: center; flex: none; }
.io-act-print { width: 30px; }
.io-act-del { width: 38px; }
.io-del-btn.el-button--text { color: #ff4949; &:hover, &:focus { color: #ff7875; } }
.el-dropdown { vertical-align: middle; }
.io-skumap-hint { font-size: 13px; color: #606266; line-height: 1.6; margin-bottom: 12px; }
.io-ds-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 4px; }
.io-ds-inv { font-weight: 600; font-size: 15px; color: #303133; }
.io-ds-progress { font-size: 12px; color: #909399; b { color: #303133; font-size: 13px; } }
.io-spacer { flex: 1; }
.io-ds-create-foot { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 10px; flex-wrap: wrap; }
.io-batch-lines { margin: 4px 12px; width: calc(100% - 24px); }
.io-pk { margin-top: 12px; }
.io-pk-head { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; font-size: 13px; }
.io-pk-extra { margin-left: 6px; }
.io-pk-over { color: #e6a23c; }
.io-pk-skip { margin-top: 4px; font-size: 12px; color: #909399; }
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
    grid-template-columns: 1fr 1fr 1fr;
    .io-up-span2 { grid-column: span 2; }
    .io-up-no-fixed ::v-deep .el-input__inner { background: #f5f7fa; color: #303133; font-weight: 600; cursor: default; }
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
/* A Unit Price the customer's price list put in */
.io-up-auto ::v-deep .el-input__inner { color: #409EFF; }
/* Order number: "Auto" while it is the suggested one, else a way back to it */
.io-up-no-auto { font-size: 11px; color: #67C23A; margin-right: 4px; cursor: default; }
.io-up-lbl-note { margin-left: 8px; font-size: 11px; font-weight: normal; color: #909399; }
.io-up-lbl-link { margin-left: 10px; font-size: 12px; font-weight: normal; vertical-align: baseline; }
.io-up-hint-link { font-size: 12px; vertical-align: baseline; margin-left: 2px; }
.io-up-pl-hint { font-size: 12px; color: #909399; margin: -6px 0 8px; }
.io-up-pl-hint b { color: #409EFF; }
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
.io-up-foot { display: flex; justify-content: space-between; align-items: flex-start; gap: 24px; }
.io-up-left { flex: 1; min-width: 0; max-width: 520px; word-break: normal; }
.io-up-remark { margin-top: 12px; }
.io-up-remark-l { margin-bottom: 4px; font-size: 13px; color: #303133; }
.io-up-remark ::v-deep .el-textarea__inner { font-family: inherit; font-size: 13px; line-height: 1.5; color: #303133; }
.io-up-remark ::v-deep .el-textarea__inner:focus { border-color: #409EFF; }
.io-ship-input { width: 124px; }
.io-disc { display: inline-flex; align-items: center; }
.io-disc-amt { color: #F56C6C; margin-right: 10px; }
.io-disc-input { width: 92px; }
.io-disc-input ::v-deep .el-input__inner { text-align: right; }
.io-disc-input ::v-deep .el-input-group__append { padding: 0 8px; }
.io-ship-input ::v-deep .el-input__inner { text-align: right; }
.io-ship-input ::v-deep .el-input-group__prepend { padding: 0 8px; }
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
.io-del-wrap { float: left; }
.io-pdf-note { float: left; line-height: 32px; font-size: 12px; color: #909399; i { margin-right: 4px; } }
.io-invdet-head { font-size: 13px; font-weight: 600; color: #303133; margin: 4px 0 8px; }
.io-invdet-row { display: flex; gap: 12px; > * { flex: 1; } }
.io-invdet-hint { font-size: 12px; color: #909399; }
</style>

<style>
/* The order window fits the screen: its title, tabs and buttons stay put
   and the content between them scrolls (2026-12-31). */
.io-detail-dlg { display: flex; flex-direction: column; max-height: calc(95vh - 40px); margin-bottom: 40px !important; }
.io-detail-dlg .el-dialog__header, .io-detail-dlg .el-dialog__footer { flex: none; }
.io-detail-dlg .el-dialog__header { padding: 16px 20px 0; }
/* the tabs used to be pulled up under the title; in a scrolling body that cuts them off */
.io-detail-dlg .io-detail-tabs { margin-top: 0 !important; }
.io-detail-dlg .el-dialog__body { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: 0 20px 12px; }
.io-detail-dlg .el-dialog__body > div > .el-tabs > .el-tabs__header,
.io-detail-dlg .el-dialog__body > .el-tabs > .el-tabs__header { position: sticky; top: 0; z-index: 5; background: #fff; margin-bottom: 12px; }
.io-detail-dlg .el-dialog__footer { padding: 10px 20px 14px; border-top: 1px solid #ebeef5; }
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
<style lang="scss">
/* the vendor menu is drawn in <body>: the current vendor is marked */
.io-vhead-menu .el-dropdown-menu__item.is-current { color: #1890ff; font-weight: 600; }
</style>
