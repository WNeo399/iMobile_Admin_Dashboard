<template>
    <div class="inflow-customers app-container">
        <div class="ic-head">
            <el-input v-model="search" size="small" clearable class="ic-search"
                placeholder="Search name, contact, phone or email…" prefix-icon="el-icon-search" @input="page = 1" />
            <span class="ic-spacer" />
            <span class="ic-meta">
                {{ filtered.length.toLocaleString() }} customers ·
                Balance <b class="owing">{{ money(totals.balance) }}</b> ·
                Available credit <b class="credit">{{ money(totals.availableCredit) }}</b>
            </span>
            <el-button v-hasPermi="['inflow:order:create']" size="small" type="primary" icon="el-icon-plus" @click="openNew">New Customer</el-button>
            <el-button size="small" icon="el-icon-refresh" :loading="loading" @click="load">Refresh</el-button>
        </div>

        <el-table v-loading="loading" :data="paged" border size="mini" height="calc(100vh - 210px)" @sort-change="onSort">
            <el-table-column prop="name" label="Customer" min-width="200" sortable="custom" show-overflow-tooltip>
                <template slot-scope="s">
                    <el-link type="primary" :underline="false" @click="openDetails(s.row)">{{ s.row.name }}</el-link>
                    <i v-if="s.row.remark" class="el-icon-chat-line-square ic-remark-icon" :title="s.row.remark" />
                </template>
            </el-table-column>
            <el-table-column prop="phone" label="Phone" width="130" show-overflow-tooltip>
                <template slot-scope="s"><span v-if="s.row.phone">{{ s.row.phone }}</span><span v-else class="ic-muted">—</span></template>
            </el-table-column>
            <el-table-column prop="contactName" label="Contact" width="130" show-overflow-tooltip>
                <template slot-scope="s"><span v-if="s.row.contactName">{{ s.row.contactName }}</span><span v-else class="ic-muted">—</span></template>
            </el-table-column>
            <el-table-column prop="email" label="Email" min-width="150" show-overflow-tooltip>
                <template slot-scope="s"><span v-if="s.row.email">{{ s.row.email }}</span><span v-else class="ic-muted">—</span></template>
            </el-table-column>
            <el-table-column prop="priceListLabel" label="Price List" width="105" align="center" sortable="custom">
                <template slot-scope="s">
                    <el-tag v-if="s.row.priceList" size="mini" effect="plain">{{ s.row.priceListLabel }}</el-tag>
                    <span v-else class="ic-muted">—</span>
                </template>
            </el-table-column>
            <el-table-column label="Terms" width="86" align="center">
                <template slot-scope="s"><span v-if="s.row.paymentTermDays">{{ s.row.paymentTermDays }} days</span><span v-else class="ic-muted">—</span></template>
            </el-table-column>
            <el-table-column label="Discount" width="86" align="center">
                <template slot-scope="s"><span v-if="s.row.discountPercent">{{ s.row.discountPercent }}%</span><span v-else class="ic-muted">—</span></template>
            </el-table-column>
            <el-table-column prop="orderCount" label="Orders" width="95" align="right" sortable="custom" />
            <!-- What the customer owes, and the credit (unapplied credit
                 notes) it can still use — as Zoho shows a customer. -->
            <el-table-column prop="balance" label="Balance" width="135" align="right" sortable="custom">
                <template slot-scope="s"><b :class="{ owing: s.row.balance > 0, 'ic-muted': !(s.row.balance > 0) }">{{ money(s.row.balance) }}</b></template>
            </el-table-column>
            <el-table-column prop="availableCredit" label="Available Credit" width="150" align="right" sortable="custom">
                <template slot-scope="s"><span :class="s.row.availableCredit > 0 ? 'credit' : 'ic-muted'">{{ money(s.row.availableCredit) }}</span></template>
            </el-table-column>
            <el-table-column label="Portal" width="95" align="center">
                <template slot-scope="s">
                    <el-tag v-if="s.row.portalEnabled" size="mini" type="success">{{ s.row.portalUserCount || 0 }} user{{ s.row.portalUserCount === 1 ? '' : 's' }}</el-tag>
                    <span v-else class="ic-muted">—</span>
                </template>
            </el-table-column>
            <!-- One action: the statement and the portal are tabs of the
                 details dialog since 2026-12-29 (user). -->
            <el-table-column label="" width="90" align="center">
                <template slot-scope="s">
                    <el-button size="mini" type="text" @click="openDetails(s.row)">Details</el-button>
                </template>
            </el-table-column>
        </el-table>

        <div class="ic-pager">
            <el-pagination background layout="total, sizes, prev, pager, next"
                :total="filtered.length" :page-size="pageSize" :page-sizes="[25, 50, 100]"
                :current-page="page" @current-change="p => page = p" @size-change="onSize" />
        </div>

        <!-- Customer details. A new customer: the info form on its own. An
             existing one: tabs — Customer Info, Order Detail (its orders,
             a row opens to its items), Payment Detail (what was paid, and
             the credit left), Manage Portal (its portal logins). -->
        <el-dialog :title="detailRow ? detailRow.name : 'New Customer'" :visible.sync="detailVisible"
            :width="detailRow ? '1080px' : '580px'" top="5vh" append-to-body :close-on-click-modal="false"
            custom-class="ic-detail-dialog">
            <div v-if="detailRow" class="ic-figures">
                <div class="ic-fig">
                    <span class="ic-fig-label">Balance</span>
                    <b :class="{ owing: detailRow.balance > 0 }">{{ money(detailRow.balance) }}</b>
                </div>
                <div class="ic-fig">
                    <span class="ic-fig-label">Available credit</span>
                    <b :class="{ credit: detailRow.availableCredit > 0 }">{{ money(detailRow.availableCredit) }}</b>
                </div>
                <div class="ic-fig">
                    <span class="ic-fig-label">Orders</span>
                    <b>{{ (detailRow.orderCount || 0).toLocaleString() }}</b>
                </div>
                <span class="ic-spacer" />
                <el-button size="mini" icon="el-icon-document" title="The full statement page: by company and date, invoices and the Excel download"
                    @click="viewStatement(detailRow)">View statement</el-button>
            </div>

            <el-tabs v-model="detailTab" :class="['ic-tabs', { 'is-new': !detailRow }]">
                <!-- 1. Customer Info -->
                <el-tab-pane label="Customer Info" name="info">
                    <el-form ref="detailForm" :model="detailForm" size="small" label-position="top" :disabled="!canEdit"
                        :class="['ic-form', { 'is-wide': !!detailRow }]" @submit.native.prevent>
                        <div class="ic-sec">
                            <div class="ic-sec-title">Contact</div>
                            <div class="ic-grid">
                                <el-form-item label="Customer name" required class="ic-full">
                                    <el-input v-model="detailForm.name" maxlength="200" :disabled="nameLocked" :title="nameLocked ? 'Its orders and portal logins use this name, so it can\'t change' : ''" placeholder="Customer name" />
                                </el-form-item>
                                <el-form-item label="Contact name">
                                    <el-input v-model="detailForm.contactName" maxlength="100" placeholder="Who we deal with" />
                                </el-form-item>
                                <el-form-item label="Phone">
                                    <el-input v-model="detailForm.phone" maxlength="60" placeholder="Phone number" />
                                </el-form-item>
                                <el-form-item label="Email" class="ic-full">
                                    <email-tags v-model="detailForm.emails" :disabled="!canEdit" />
                                </el-form-item>
                                <el-form-item label="Address" class="ic-full">
                                    <el-input v-model="detailForm.address" type="textarea" :rows="2" maxlength="500" placeholder="Address" />
                                </el-form-item>
                            </div>
                        </div>
                        <div class="ic-sec">
                            <div class="ic-sec-title">Orders</div>
                            <div class="ic-grid">
                                <el-form-item label="Price list">
                                    <el-select v-model="detailForm.priceList" clearable placeholder="No price list" class="ic-wide">
                                        <el-option v-for="p in priceLists" :key="p.key" :label="p.label" :value="p.key" />
                                    </el-select>
                                </el-form-item>
                                <el-form-item label="Payment terms">
                                    <el-select v-model="detailForm.paymentTermDays" clearable placeholder="No payment terms" class="ic-wide">
                                        <el-option v-for="d in termDays" :key="d" :label="d + ' days'" :value="d" />
                                    </el-select>
                                </el-form-item>
                                <el-form-item label="Discount">
                                    <el-input v-model="detailForm.discountPercent" maxlength="6" placeholder="0" class="ic-wide"><template slot="append">%</template></el-input>
                                </el-form-item>
                                <el-form-item label="Default company">
                                    <el-select v-model="detailForm.defaultVendor" clearable filterable class="ic-wide"
                                        :placeholder="generalVendor ? generalVendor + ' (default)' : 'No default company'">
                                        <el-option v-for="v in vendorOptions" :key="v" :label="v" :value="v" />
                                    </el-select>
                                </el-form-item>
                                <el-form-item label="Remark" class="ic-full">
                                    <el-input v-model="detailForm.remark" type="textarea" :rows="3" maxlength="2000" placeholder="Notes about this customer" />
                                </el-form-item>
                            </div>
                        </div>
                    </el-form>
                </el-tab-pane>

                <!-- 2. Order Detail -->
                <el-tab-pane v-if="detailRow" label="Order Detail" name="orders">
                    <div class="ic-tab-bar">
                        <el-radio-group v-model="orderFilter" size="mini" @change="orderPage = 1">
                            <el-radio-button v-for="f in orderFilters" :key="f.key" :label="f.key">{{ f.label }}<span class="ic-n">{{ f.count }}</span></el-radio-button>
                        </el-radio-group>
                        <el-input v-model="orderSearch" size="mini" clearable class="ic-tab-search"
                            placeholder="Invoice # or company…" prefix-icon="el-icon-search" @input="orderPage = 1" />
                        <span class="ic-spacer" />
                        <span class="ic-meta">
                            {{ shownOrders.length }} of {{ orders.length }} orders ·
                            Total <b>{{ money(orderTotals.total) }}</b> ·
                            Balance <b :class="outClass(orderTotals.balance)">{{ money(orderTotals.balance) }}</b>
                        </span>
                        <el-button size="mini" icon="el-icon-refresh" circle title="Refresh" :loading="ordersLoading" @click="loadOrders" />
                    </div>
                    <el-table ref="ordersTable" v-loading="ordersLoading" :data="pagedOrders" border size="mini"
                        :max-height="tabHeight" row-key="_id" class="ic-orders" @expand-change="onOrderExpand">
                        <el-table-column type="expand" width="34">
                            <template slot-scope="s">
                                <div class="ic-lines">
                                    <div v-if="linesOf(s.row).loading" class="ic-lines-note"><i class="el-icon-loading" /> Loading the items…</div>
                                    <div v-else-if="linesOf(s.row).error" class="ic-lines-note">{{ linesOf(s.row).error }}</div>
                                    <div v-else-if="!linesOf(s.row).items.length" class="ic-lines-note">No line items on this order.</div>
                                    <el-table v-else :data="linesOf(s.row).items" size="mini" :max-height="260">
                                        <el-table-column label="Item" min-width="320">
                                            <template slot-scope="l">
                                                <div class="ic-li-desc">{{ l.row.description }}</div>
                                                <div v-if="l.row.sku" class="ic-li-sku">SKU: {{ l.row.sku }}</div>
                                            </template>
                                        </el-table-column>
                                        <el-table-column prop="quantity" label="Qty" width="80" align="right" />
                                        <el-table-column label="Unit price" width="120" align="right"><template slot-scope="l">{{ money(l.row.unitPrice) }}</template></el-table-column>
                                        <el-table-column label="Subtotal" width="130" align="right"><template slot-scope="l">{{ money(l.row.subTotal) }}</template></el-table-column>
                                    </el-table>
                                </div>
                            </template>
                        </el-table-column>
                        <el-table-column label="Invoice #" min-width="160" show-overflow-tooltip>
                            <template slot-scope="s">
                                <el-link type="primary" :underline="false" title="Show the items" @click="toggleOrder(s.row)">{{ s.row.invoiceNumber || '—' }}</el-link>
                                <span v-if="s.row.customNumber" class="ic-cust-no" :title="'Custom order number: ' + s.row.customNumber">{{ s.row.customNumber }}</span>
                                <el-tag v-if="isCreditRow(s.row)" size="mini" type="info" class="ic-cn">CN</el-tag>
                            </template>
                        </el-table-column>
                        <el-table-column label="Date" width="92"><template slot-scope="s">{{ dateStr(s.row) }}</template></el-table-column>
                        <el-table-column prop="vendor" label="Company" min-width="110" show-overflow-tooltip />
                        <el-table-column label="Items" width="58" align="right"><template slot-scope="s">{{ s.row.lineItemCount == null ? '—' : s.row.lineItemCount }}</template></el-table-column>
                        <!-- a credit note waiting for approval has no paid / balance and is not in the sums -->
                        <el-table-column label="Total" width="100" align="right"><template slot-scope="s"><span :class="{ neg: s.row.totalAmount < 0 && !notMoney(s.row), 'ic-muted': notMoney(s.row) }" :title="s.row.pendingApproval ? 'Waiting for approval — not credit yet' : ''">{{ money(s.row.totalAmount) }}</span></template></el-table-column>
                        <el-table-column label="Paid" width="96" align="right"><template slot-scope="s"><span v-if="notMoney(s.row)" class="ic-muted">—</span><template v-else>{{ money(s.row.paidAmount) }}</template></template></el-table-column>
                        <el-table-column label="Balance" width="100" align="right"><template slot-scope="s"><span v-if="notMoney(s.row)" class="ic-muted">—</span><span v-else :class="outClass(s.row.balance)">{{ money(s.row.balance) }}</span></template></el-table-column>
                        <el-table-column label="Status" width="98" align="center"><template slot-scope="s"><el-tag v-if="s.row.pendingApproval" size="mini" type="warning" effect="plain">Pending</el-tag><el-tag v-else size="mini" :type="statusTag(s.row.status)">{{ statusLabel(s.row.status) }}</el-tag></template></el-table-column>
                        <el-table-column label="Dispatch" width="98" align="center">
                            <template slot-scope="s">
                                <el-tag v-if="s.row.dispatchLinked || s.row.dispatchVia === 'pick'" size="mini" effect="plain" :type="dispatchTag(s.row.dispatchStatus)"
                                    :title="`${s.row.dispatchDispatchedQty || 0} of ${s.row.dispatchOrderedQty || 0} dispatched`">{{ dispatchLabel(s.row.dispatchStatus) }}</el-tag>
                                <span v-else class="ic-muted">—</span>
                            </template>
                        </el-table-column>
                        <el-table-column v-if="canOpenOrders" label="" width="62" align="center">
                            <template slot-scope="s">
                                <el-button size="mini" type="text" title="Open this order on the Sales Orders page" @click="openOrder(s.row)">Open</el-button>
                            </template>
                        </el-table-column>
                        <template slot="empty"><span>{{ orders.length ? 'No orders match.' : 'No orders for this customer yet.' }}</span></template>
                    </el-table>
                    <el-pagination v-if="shownOrders.length > orderPageSize" small background layout="total, prev, pager, next"
                        :total="shownOrders.length" :page-size="orderPageSize" :current-page="orderPage"
                        class="ic-tab-pager" @current-change="p => orderPage = p" />
                </el-tab-pane>

                <!-- 3. Payment Detail -->
                <el-tab-pane v-if="detailRow" label="Payment Detail" name="payments">
                    <div class="ic-tab-bar">
                        <el-radio-group v-model="payFilter" size="mini" @change="payPage = 1">
                            <el-radio-button v-for="f in payFilters" :key="f.key" :label="f.key">{{ f.label }}<span class="ic-n">{{ f.count }}</span></el-radio-button>
                        </el-radio-group>
                        <el-input v-model="paySearch" size="mini" clearable class="ic-tab-search"
                            placeholder="Invoice #, note or user…" prefix-icon="el-icon-search" @input="payPage = 1" />
                        <span class="ic-spacer" />
                        <span class="ic-meta">
                            Cash <b>{{ money(paySummary.cash) }}</b> ·
                            Credit applied <b>{{ money(paySummary.creditApplied) }}</b>
                        </span>
                        <el-button size="mini" icon="el-icon-refresh" circle title="Refresh" :loading="payLoading" @click="loadPayments" />
                    </div>
                    <el-table v-loading="payLoading" :data="pagedPayments" border size="mini" :max-height="payHeight">
                        <el-table-column label="Date" width="100"><template slot-scope="s">{{ dateOnly(s.row.date) }}</template></el-table-column>
                        <el-table-column label="Invoice #" min-width="170" show-overflow-tooltip>
                            <template slot-scope="s">
                                <el-link type="primary" :underline="false" title="Show this order" @click="showOrder(s.row.invoiceNumber)">{{ s.row.invoiceNumber || '—' }}</el-link>
                            </template>
                        </el-table-column>
                        <el-table-column prop="vendor" label="Company" min-width="120" show-overflow-tooltip />
                        <el-table-column label="Type" min-width="170" show-overflow-tooltip>
                            <template slot-scope="s">
                                <el-tag v-if="s.row.method === 'credit'" size="mini" type="warning" effect="plain">Credit · {{ s.row.creditNoteNumber || '—' }}</el-tag>
                                <el-tag v-else size="mini" type="success" effect="plain">Cash</el-tag>
                            </template>
                        </el-table-column>
                        <el-table-column label="Amount" width="115" align="right"><template slot-scope="s"><b>{{ money(s.row.amount) }}</b></template></el-table-column>
                        <el-table-column label="Note" min-width="150" show-overflow-tooltip>
                            <template slot-scope="s"><span v-if="s.row.note">{{ s.row.note }}</span><span v-else class="ic-muted">—</span></template>
                        </el-table-column>
                        <el-table-column label="Recorded by" width="150" show-overflow-tooltip>
                            <template slot-scope="s"><span v-if="s.row.recordedBy">{{ s.row.recordedBy }}</span><span v-else class="ic-muted">—</span></template>
                        </el-table-column>
                        <template slot="empty"><span>{{ payments.length ? 'No payments match.' : 'No payments recorded for this customer yet.' }}</span></template>
                    </el-table>
                    <el-pagination v-if="shownPayments.length > payPageSize" small background layout="total, prev, pager, next"
                        :total="shownPayments.length" :page-size="payPageSize" :current-page="payPage"
                        class="ic-tab-pager" @current-change="p => payPage = p" />

                    <!-- What makes up Available credit: credit notes not fully
                         applied yet (and any invoice paid over its total). -->
                    <template v-if="payCredits.length">
                        <div class="ic-sub">Credit still to use <b class="credit">{{ money(paySummary.availableCredit) }}</b></div>
                        <el-table :data="payCredits" border size="mini" :max-height="creditHeight">
                            <el-table-column label="Credit note #" min-width="200" show-overflow-tooltip>
                                <template slot-scope="s">
                                    <el-link type="primary" :underline="false" title="Show this order" @click="showOrder(s.row.invoiceNumber)">{{ s.row.invoiceNumber || '—' }}</el-link>
                                    <el-tag v-if="!s.row.isCreditNote" size="mini" type="info" class="ic-cn">Overpaid</el-tag>
                                </template>
                            </el-table-column>
                            <el-table-column label="Date" width="110"><template slot-scope="s">{{ dateStr(s.row) }}</template></el-table-column>
                            <el-table-column label="Total" width="130" align="right"><template slot-scope="s">{{ money(s.row.totalAmount) }}</template></el-table-column>
                            <el-table-column label="Used" width="130" align="right"><template slot-scope="s">{{ s.row.isCreditNote ? money(s.row.used) : '—' }}</template></el-table-column>
                            <el-table-column label="Available" width="130" align="right"><template slot-scope="s"><b class="credit">{{ money(s.row.available) }}</b></template></el-table-column>
                        </el-table>
                    </template>
                </el-tab-pane>

                <!-- 4. Manage Portal -->
                <el-tab-pane v-if="detailRow && canPortal" label="Manage Portal" name="portal">
                    <div v-loading="portalLoading" class="ic-portal">
                        <div class="ic-portal-status">
                            Portal is <el-tag size="mini" :type="portalEnabled ? 'success' : 'info'">{{ portalEnabled ? 'enabled' : 'not enabled' }}</el-tag>
                            <span class="ic-portal-hint">The customer signs in with a login below to view their statement.</span>
                        </div>

                        <!-- Device purchases are no longer linked here: since
                             2026-11-09 they come with the Devices Customer role,
                             linked per login on System → Users. -->
                        <div class="ic-portal-hint ic-portal-devices-note">
                            Refurbished-device purchases: give a login the Devices Customer role on System → Users.
                        </div>

                        <el-table v-if="portalUsers.length" :data="portalUsers" size="mini" border class="ic-portal-table">
                            <el-table-column prop="username" label="Username" min-width="150" show-overflow-tooltip />
                            <el-table-column prop="email" label="Email" min-width="180" show-overflow-tooltip><template slot-scope="s">{{ s.row.email || '—' }}</template></el-table-column>
                            <el-table-column label="Status" width="100" align="center"><template slot-scope="s"><el-tag size="mini" :type="s.row.active === false ? 'info' : 'success'">{{ s.row.active === false ? 'Disabled' : 'Active' }}</el-tag></template></el-table-column>
                            <el-table-column label="" width="220" align="right">
                                <template slot-scope="s">
                                    <el-button size="mini" type="text" @click="resetPortalPassword(s.row)">Reset PW</el-button>
                                    <el-button size="mini" type="text" @click="togglePortalUser(s.row)">{{ s.row.active === false ? 'Enable' : 'Disable' }}</el-button>
                                    <el-button size="mini" type="text" class="ic-del" @click="deletePortalUser(s.row)">Delete</el-button>
                                </template>
                            </el-table-column>
                        </el-table>
                        <div v-else class="ic-empty2">No portal logins yet.</div>

                        <div class="ic-add">
                            <div class="ic-add-title">Add a login</div>
                            <el-form :inline="true" size="small" @submit.native.prevent>
                                <el-form-item><el-input v-model="addForm.username" placeholder="Username" style="width:170px" /></el-form-item>
                                <el-form-item><el-input v-model="addForm.password" placeholder="Password" style="width:170px" show-password /></el-form-item>
                                <el-form-item><el-input v-model="addForm.email" placeholder="Email (optional)" style="width:210px" /></el-form-item>
                                <el-form-item><el-button type="primary" :loading="adding" @click="addPortalUser">Add</el-button></el-form-item>
                            </el-form>
                        </div>
                    </div>
                </el-tab-pane>
            </el-tabs>

            <span slot="footer">
                <el-button size="small" @click="detailVisible = false">{{ showSave ? 'Cancel' : 'Close' }}</el-button>
                <el-button v-if="showSave" type="primary" size="small" :loading="detailSaving" @click="saveDetails">
                    {{ detailRow ? 'Save' : 'Add Customer' }}
                </el-button>
            </span>
        </el-dialog>
    </div>
</template>

<script>
import {
    getInflowCustomers, createInflowCustomer, updateInflowCustomer, getInflowCustomerStatement, getInflowCustomerPayments,
    getInflowOrder, getInflowPortal, createInflowPortalUser, updateInflowPortalUser, deleteInflowPortalUser,
    getInflowFilters
} from '@/api/inflow'
import { PAYMENT_TERM_DAYS, discNum, discBad, discText } from '@/utils/inflowOrderLines'
import { checkPermi } from '@/utils/permission'
import EmailTags, { badEmail } from './components/EmailTags'

// The four Zoho Inventory price lists (the backend's CUSTOMER_PRICE_LISTS).
const PRICE_LISTS = [
    { key: 'platinum', label: 'Platinum' },
    { key: 'vip', label: 'VIP' },
    { key: 'svip', label: 'SVIP' },
    { key: 'wholesale', label: 'Wholesale' }
]
const BLANK = { name: '', contactName: '', phone: '', emails: [], address: '', remark: '', priceList: '', defaultVendor: '', paymentTermDays: '', discountPercent: '' }
const NO_PAY = { count: 0, cash: 0, creditApplied: 0, availableCredit: 0 }
const has = (v, q) => String(v || '').toLowerCase().indexOf(q) !== -1

export default {
    name: 'InflowCustomers',
    components: { EmailTags },
    data() {
        return {
            loading: false,
            all: [],
            search: '',
            page: 1,
            pageSize: 25,
            sort: 'balance',
            order: 'descending',
            priceLists: PRICE_LISTS,
            termDays: PAYMENT_TERM_DAYS,
            // Default Vendor: the vendors to pick from, and the vendor a
            // customer without its own gets (marked Default on InFlow → Vendor)
            vendorOptions: [],
            generalVendor: '',
            // Customer details dialog (detailRow = null → a new customer)
            detailVisible: false,
            detailSaving: false,
            detailRow: null,
            detailForm: { ...BLANK },
            detailTab: 'info',
            // the most a tab's table may take (px — el-table reads a number)
            tabHeight: 420,
            // Order Detail tab
            orders: [],
            ordersLoaded: false,
            ordersLoading: false,
            orderFilter: 'all',
            orderSearch: '',
            orderPage: 1,
            orderPageSize: 50,
            orderLines: {}, // order id → { loading, error, items } once its row was opened
            // Payment Detail tab
            payments: [],
            payCredits: [],
            paySummary: { ...NO_PAY },
            payLoaded: false,
            payLoading: false,
            payFilter: 'all',
            paySearch: '',
            payPage: 1,
            payPageSize: 50,
            // Manage Portal tab
            portalLoaded: false,
            portalLoading: false,
            portalCustomer: null,
            portalEnabled: false,
            portalUsers: [],
            adding: false,
            addForm: { username: '', password: '', email: '' }
        }
    },
    computed: {
        // Adding and editing customers goes with creating orders.
        canEdit() { return checkPermi(['inflow:order:create']) },
        canPortal() { return checkPermi(['inflow:portal:manage']) },
        canOpenOrders() { return checkPermi(['inflow:order:view']) },
        // Save belongs to the info form only.
        showSave() { return this.canEdit && this.detailTab === 'info' },
        // The name links the customer to its orders and portal logins.
        nameLocked() {
            const r = this.detailRow
            return !!(r && ((r.orderCount || 0) > 0 || (r.portalUserCount || 0) > 0))
        },
        filtered() {
            const q = (this.search || '').trim().toLowerCase()
            let rows = q
                ? this.all.filter(c => [c.name, c.contactName, c.phone, c.email].some(v => String(v || '').toLowerCase().indexOf(q) !== -1))
                : this.all.slice()
            if (this.sort) {
                const dir = this.order === 'ascending' ? 1 : -1
                rows.sort((a, b) => {
                    const av = a[this.sort], bv = b[this.sort]
                    if (typeof av === 'string' || typeof bv === 'string') return String(av || '').localeCompare(String(bv || '')) * dir
                    return ((av || 0) - (bv || 0)) * dir
                })
            }
            return rows
        },
        totals() {
            return this.filtered.reduce((t, c) => {
                t.balance += Number(c.balance) || 0
                t.availableCredit += Number(c.availableCredit) || 0
                return t
            }, { balance: 0, availableCredit: 0 })
        },
        paged() {
            const start = (this.page - 1) * this.pageSize
            return this.filtered.slice(start, start + this.pageSize)
        },
        // ── Order Detail ──
        orderFilters() {
            const o = this.orders
            return [
                { key: 'all', label: 'All', count: o.length },
                { key: 'outstanding', label: 'Outstanding', count: o.filter(this.isOwing).length },
                { key: 'paid', label: 'Paid', count: o.filter(r => r.status === 'paid').length },
                { key: 'credits', label: 'Credits', count: o.filter(this.isCreditRow).length }
            ]
        },
        shownOrders() {
            const q = (this.orderSearch || '').trim().toLowerCase()
            const f = this.orderFilter
            return this.orders.filter(o => {
                if (f === 'outstanding' && !this.isOwing(o)) return false
                if (f === 'paid' && o.status !== 'paid') return false
                if (f === 'credits' && !this.isCreditRow(o)) return false
                return !q || has(o.invoiceNumber, q) || has(o.customNumber, q) || has(o.vendor, q)
            })
        },
        pagedOrders() {
            const start = (this.orderPage - 1) * this.orderPageSize
            return this.shownOrders.slice(start, start + this.orderPageSize)
        },
        orderTotals() {
            return this.shownOrders.reduce((t, o) => {
                // a credit note not approved yet: not money
                if (this.notMoney(o)) return t
                t.total += Number(o.totalAmount) || 0
                t.balance += Number(o.balance) || 0
                return t
            }, { total: 0, balance: 0 })
        },
        // ── Payment Detail ──
        payFilters() {
            const p = this.payments
            return [
                { key: 'all', label: 'All', count: p.length },
                { key: 'cash', label: 'Cash', count: p.filter(r => r.method !== 'credit').length },
                { key: 'credit', label: 'Credit applied', count: p.filter(r => r.method === 'credit').length }
            ]
        },
        shownPayments() {
            const q = (this.paySearch || '').trim().toLowerCase()
            const f = this.payFilter
            return this.payments.filter(p => {
                if (f === 'cash' && p.method === 'credit') return false
                if (f === 'credit' && p.method !== 'credit') return false
                return !q || [p.invoiceNumber, p.vendor, p.note, p.recordedBy, p.creditNoteNumber].some(v => has(v, q))
            })
        },
        pagedPayments() {
            const start = (this.payPage - 1) * this.payPageSize
            return this.shownPayments.slice(start, start + this.payPageSize)
        },
        // The credit list under the payments: about a third of the room.
        creditHeight() { return Math.round(Math.min(170, Math.max(104, this.tabHeight * 0.35))) },
        // The payments table gives up that room (the list + its heading).
        payHeight() {
            const n = this.payCredits.length
            if (!n) return this.tabHeight
            return Math.max(140, this.tabHeight - Math.min(this.creditHeight, 37 + n * 33) - 44)
        }
    },
    watch: {
        detailTab(tab) { this.ensureTab(tab) }
    },
    created() {
        this.load()
    },
    methods: {
        async load() {
            this.loading = true
            try {
                const r = await getInflowCustomers()
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.all = r.rows || []
                // the open details follow the fresh row (figures, login count)
                if (this.detailVisible && this.detailRow) {
                    const fresh = this.all.find(c => c.name === this.detailRow.name)
                    if (fresh) { this.detailRow = fresh; this.portalCustomer = fresh }
                }
            } catch (e) {
                this.$message.error(this.msg(e, 'Failed to load customers'))
            } finally {
                this.loading = false
            }
        },
        onSort({ prop, order }) {
            this.sort = order ? prop : 'balance'
            this.order = order || 'descending'
            this.page = 1
        },
        onSize(s) { this.pageSize = s; this.page = 1 },
        viewStatement(row) {
            this.detailVisible = false
            this.$router.push({ path: '/statement/index', query: { customer: row.name } })
        },
        // ── Customer details ──
        resetTabs() {
            this.detailTab = 'info'
            this.tabHeight = Math.max(240, window.innerHeight - 440)
            this.orders = []; this.ordersLoaded = false; this.ordersLoading = false
            this.orderFilter = 'all'; this.orderSearch = ''; this.orderPage = 1; this.orderLines = {}
            this.payments = []; this.payCredits = []; this.paySummary = { ...NO_PAY }
            this.payLoaded = false; this.payLoading = false
            this.payFilter = 'all'; this.paySearch = ''; this.payPage = 1
            this.portalLoaded = false; this.portalLoading = false; this.portalEnabled = false; this.portalUsers = []
            this.addForm = { username: '', password: '', email: '' }
        },
        // The vendors for Default Vendor (fresh each time the details open).
        async loadVendors() {
            try {
                const r = await getInflowFilters()
                if (!r || !r.success) return
                this.vendorOptions = r.vendorOptions || r.vendors || []
                this.generalVendor = r.defaultVendor || ''
            } catch (e) { /* the box just offers no companies */ }
        },
        openNew() {
            this.detailRow = null
            this.portalCustomer = null
            this.resetTabs()
            this.detailForm = { ...BLANK, emails: [] }
            this.detailVisible = true
            this.loadVendors()
        },
        openDetails(row) {
            this.detailRow = row
            this.portalCustomer = row
            this.resetTabs()
            this.detailForm = {
                name: row.name || '',
                contactName: row.contactName || '',
                phone: row.phone || '',
                emails: Array.isArray(row.emails) ? row.emails.slice() : String(row.email || '').split(/[,;\s]+/).filter(Boolean),
                address: row.address || '',
                remark: row.remark || '',
                priceList: row.priceList || '',
                paymentTermDays: row.paymentTermDays || '',
                discountPercent: discText(row.discountPercent),
                defaultVendor: row.defaultVendor || ''
            }
            this.detailVisible = true
            this.loadVendors()
        },
        // A tab loads its data the first time it is shown.
        ensureTab(tab) {
            if (!this.detailRow) return
            if (tab === 'orders' && !this.ordersLoaded && !this.ordersLoading) this.loadOrders()
            if (tab === 'payments' && !this.payLoaded && !this.payLoading) this.loadPayments()
            if (tab === 'portal' && !this.portalLoaded && !this.portalLoading) this.refreshPortal()
        },
        // Still on that customer? (an answer for one closed meanwhile is dropped)
        stillOn(name) { return !!this.detailRow && this.detailRow.name === name },
        async saveDetails() {
            const f = this.detailForm
            if (discBad(f.discountPercent)) { this.$message.warning('The discount is a percentage from 0 to 100.'); return }
            const data = {
                name: String(f.name || '').replace(/\s+/g, ' ').trim(),
contactName: String(f.contactName || '').replace(/\s+/g, ' ').trim(),
                phone: String(f.phone || '').trim(),
                email: (f.emails || []).join(', '),
                address: String(f.address || '').trim(),
                remark: String(f.remark || '').trim(),
                priceList: f.priceList || '',
                paymentTermDays: f.paymentTermDays || '',
                discountPercent: discNum(f.discountPercent),
                defaultVendor: f.defaultVendor || ''
            }
            if (!data.name) { this.$message.warning("Type the customer's name."); return }
            const wrong = badEmail(f.emails)
            if (wrong) { this.$message.warning(`"${wrong}" doesn't look like an email address.`); return }
            const isNew = !this.detailRow
            if (!isNew && this.nameLocked) delete data.name
            this.detailSaving = true
            try {
                const r = isNew ? await createInflowCustomer(data) : await updateInflowCustomer(this.detailRow.name, data)
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                const name = (r.customer && r.customer.name) || data.name
                this.$message.success(isNew ? `Customer ${name} added` : r.unchanged ? 'Nothing changed' : `${name} saved`)
                this.detailVisible = false
                this.load()
            } catch (e) {
                this.$message.error(this.msg(e, 'Failed to save the customer'))
            } finally {
                this.detailSaving = false
            }
        },
        // ── Order Detail ──
        async loadOrders() {
            const name = this.detailRow && this.detailRow.name
            if (!name) return
            this.ordersLoading = true
            try {
                const r = await getInflowCustomerStatement(name)
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                if (!this.stillOn(name)) return
                this.orders = r.orders || []
                this.ordersLoaded = true
            } catch (e) {
                if (this.stillOn(name)) this.$message.error(this.msg(e, 'Failed to load the orders'))
            } finally {
                if (this.stillOn(name)) this.ordersLoading = false
            }
        },
        linesOf(row) { return this.orderLines[row._id] || { loading: true, error: '', items: [] } },
        // The invoice number opens / closes the row like its arrow does.
        toggleOrder(row) {
            if (this.$refs.ordersTable) this.$refs.ordersTable.toggleRowExpansion(row)
        },
        onOrderExpand(row, open) {
            const isOpen = Array.isArray(open) ? open.some(r => r._id === row._id) : !!open
            if (isOpen && !this.orderLines[row._id]) this.loadLines(row)
        },
        async loadLines(row) {
            const id = row._id
            this.$set(this.orderLines, id, { loading: true, error: '', items: [] })
            try {
                const r = await getInflowOrder(id)
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.$set(this.orderLines, id, { loading: false, error: '', items: (r.order && r.order.lineItems) || [] })
            } catch (e) {
                this.$set(this.orderLines, id, { loading: false, error: this.msg(e, "Couldn't load the items of this order."), items: [] })
            }
        },
        openOrder(row) {
            this.detailVisible = false
            // a credit note has its own page (2026-12-30)
            this.$router.push({ path: this.isCreditRow(row) ? '/inflow/creditNotes' : '/inflow/salesOrders', query: { open: row._id } })
        },
        // From a payment (or a credit note) to its order on the Order Detail tab.
        showOrder(invoiceNumber) {
            if (!invoiceNumber) return
            this.orderFilter = 'all'
            this.orderSearch = invoiceNumber
            this.orderPage = 1
            this.detailTab = 'orders'
        },
        // ── Payment Detail ──
        async loadPayments() {
            const name = this.detailRow && this.detailRow.name
            if (!name) return
            this.payLoading = true
            try {
                const r = await getInflowCustomerPayments(name)
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                if (!this.stillOn(name)) return
                this.payments = r.payments || []
                this.payCredits = r.credits || []
                this.paySummary = { ...NO_PAY, ...(r.summary || {}) }
                this.payLoaded = true
            } catch (e) {
                if (this.stillOn(name)) this.$message.error(this.msg(e, 'Failed to load the payments'))
            } finally {
                if (this.stillOn(name)) this.payLoading = false
            }
        },
        // ── Manage Portal ──
        async refreshPortal() {
            const name = this.portalCustomer && this.portalCustomer.name
            if (!name) return
            this.portalLoading = true
            try {
                const r = await getInflowPortal(name)
                if (!this.stillOn(name)) return
                if (r && r.success) {
                    this.portalEnabled = r.portalEnabled
                    this.portalUsers = r.users || []
                    this.portalLoaded = true
                }
            } catch (e) {
                if (this.stillOn(name)) this.$message.error(this.msg(e, 'Failed to load portal'))
            } finally {
                if (this.stillOn(name)) this.portalLoading = false
            }
        },
        async addPortalUser() {
            const u = (this.addForm.username || '').trim()
            const p = this.addForm.password
            if (!u || !p) { this.$message.warning('Username and password are required.'); return }
            this.adding = true
            try {
                const r = await createInflowPortalUser(this.portalCustomer.name, { username: u, password: p, email: (this.addForm.email || '').trim() })
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                this.$message.success('Login created')
                this.addForm = { username: '', password: '', email: '' }
                await this.refreshPortal()
                this.load()
            } catch (e) {
                this.$message.error(this.msg(e, 'Failed to create login'))
            } finally { this.adding = false }
        },
        async togglePortalUser(user) {
            try {
                const r = await updateInflowPortalUser(this.portalCustomer.name, user._id, { active: user.active === false })
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                await this.refreshPortal()
            } catch (e) { this.$message.error(this.msg(e, 'Failed to update login')) }
        },
        resetPortalPassword(user) {
            this.$prompt('New password for ' + user.username, 'Reset password', { inputType: 'password', confirmButtonText: 'Set', cancelButtonText: 'Cancel' })
                .then(async ({ value }) => {
                    if (!value) { this.$message.warning('Password required'); return }
                    try {
                        const r = await updateInflowPortalUser(this.portalCustomer.name, user._id, { password: value })
                        if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                        this.$message.success('Password reset')
                    } catch (e) { this.$message.error(this.msg(e, 'Failed to reset password')) }
                }).catch(() => {})
        },
        deletePortalUser(user) {
            this.$confirm(`Delete login "${user.username}"?`, 'Delete login', { type: 'warning', confirmButtonText: 'Delete', cancelButtonText: 'Cancel' })
                .then(async () => {
                    try {
                        const r = await deleteInflowPortalUser(this.portalCustomer.name, user._id)
                        if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                        this.$message.success('Login deleted')
                        await this.refreshPortal()
                        this.load()
                    } catch (e) { this.$message.error(this.msg(e, 'Failed to delete login')) }
                }).catch(() => {})
        },
        // ── shared with the Statement / Sales Orders pages ──
        statusTag(s) { return { unpaid: 'danger', partial: 'warning', paid: 'success', credit: 'info' }[s] || 'info' },
        statusLabel(s) { return { unpaid: 'Unpaid', partial: 'Partial', paid: 'Paid', credit: 'Credit' }[s] || s },
        dispatchTag(s) { return { pending: 'danger', partial: 'warning', dispatched: 'success', closed: 'info' }[s] || 'info' },
        dispatchLabel(s) { return { pending: 'Pending', partial: 'Partial', dispatched: 'Dispatched', closed: 'Closed' }[s] || s },
        // A credit note: flagged as one, tagged Credit, or a negative total.
        isCreditRow(o) { return !!o.isCreditNote || o.status === 'credit' || (Number(o.totalAmount) || 0) < 0 },
        isOwing(o) { return (Number(o.balance) || 0) > 0.005 },
        // an order without its invoice, a credit note waiting for approval
        notMoney(o) { return o.pendingApproval === true },
        outClass(v) { const n = Number(v); if (n > 0.005) return 'owing'; if (n < -0.005) return 'neg'; return '' },
        dateStr(o) {
            if (o && o.invoiceDateRaw) return o.invoiceDateRaw
            if (o && o.invoiceDate) return this.dateOnly(o.invoiceDate)
            return '—'
        },
        dateOnly(v) {
            if (!v) return '—'
            const d = new Date(v)
            return isNaN(d) ? '—' : d.toLocaleDateString('en-AU')
        },
        money(v) {
            const n = Number(v)
            if (!isFinite(n)) return '—'
            return (n < 0 ? '-$' : '$') + Math.abs(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
        },
        msg(e, fallback) { return (e.response && e.response.data && e.response.data.message) || e.message || fallback }
    }
}
</script>

<style lang="scss" scoped>
.inflow-customers { padding: 12px 16px; }
.ic-head { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; }
.ic-search { width: 260px; }
.ic-spacer { flex: 1; }
.ic-meta { font-size: 12px; color: #909399; margin-right: 6px; white-space: nowrap; }
.ic-meta b { color: #303133; }
.ic-pager { margin-top: 10px; text-align: right; }
.owing, .ic-meta b.owing { color: #E6A23C; }
.credit, .ic-meta b.credit { color: #67C23A; }
.neg, .ic-meta b.neg { color: #67C23A; }
.ic-muted { color: #c0c4cc; }
.ic-del { color: #F56C6C; }
.ic-remark-icon { color: #909399; margin-left: 6px; cursor: help; }
.ic-figures { display: flex; align-items: center; gap: 26px; background: #f7f9fc; border: 1px solid #ebeef5; border-radius: 4px; padding: 10px 14px; margin: -6px 0 12px; }
.ic-fig { display: flex; flex-direction: column; }
.ic-fig-label { font-size: 11px; color: #909399; }
.ic-fig b { font-size: 16px; color: #303133; }
.ic-fig b.owing { color: #E6A23C; }
.ic-fig b.credit { color: #67C23A; }
/* A new customer has the form only — no tab strip. */
.ic-tabs.is-new ::v-deep .el-tabs__header { display: none; }
.ic-tabs ::v-deep .el-tabs__header { margin-bottom: 14px; }
.ic-tabs ::v-deep .el-tabs__item { font-size: 13px; }
.ic-form ::v-deep .el-form-item { margin-bottom: 12px; }
.ic-form ::v-deep .el-form-item__label { padding: 0; line-height: 22px; font-size: 12px; color: #909399; }
.ic-sec { border: 1px solid #ebeef5; border-radius: 6px; padding: 12px 16px 2px; margin-bottom: 12px; background: #fff; }
.ic-sec-title { font-size: 13px; font-weight: 600; color: #303133; margin-bottom: 8px; }
.ic-grid { display: grid; grid-template-columns: 1fr 1fr; column-gap: 16px; }
.ic-full { grid-column: 1 / -1; }
.ic-wide { width: 100%; }

.ic-form ::v-deep .el-textarea__inner { font-family: inherit; }
/* Beside the other tabs the form has room for two columns. */
.ic-form.is-wide { display: grid; grid-template-columns: 1fr 1fr; column-gap: 14px; align-items: start; }
.ic-form.is-wide .ic-full { grid-column: 1 / -1; }
.ic-hint { font-size: 12px; color: #909399; line-height: 1.5; margin-top: 4px; word-break: normal; }
.ic-tab-bar { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }
.ic-tab-search { width: 220px; }
.ic-n { margin-left: 5px; opacity: .65; font-variant-numeric: tabular-nums; }
.ic-tab-pager { margin-top: 8px; text-align: right; }
.ic-cn { margin-left: 6px; }
.ic-cust-no { margin-left: 6px; padding: 0 5px; border-radius: 3px; background: #f4f4f5; color: #606266; font-size: 11px; line-height: 16px; display: inline-block; vertical-align: middle; }
.ic-orders ::v-deep .el-table__expanded-cell { padding: 10px 14px 12px 46px; background: #fafbfc; }
.ic-orders ::v-deep .el-table__expanded-cell:hover { background: #fafbfc !important; }
.ic-lines-note { font-size: 12px; color: #909399; padding: 4px 0; }
.ic-li-desc { color: #303133; line-height: 1.3; }
.ic-li-sku { font-size: 12px; color: #909399; line-height: 1.3; margin-top: 1px; }
.ic-sub { font-weight: 600; font-size: 13px; color: #303133; margin: 16px 0 8px; }
.ic-sub b { margin-left: 6px; }
.ic-portal { min-height: 220px; }
.ic-portal-status { font-size: 13px; color: #606266; margin-bottom: 12px; }
.ic-portal-hint { color: #909399; font-size: 12px; margin-left: 8px; }
.ic-portal-devices-note { margin: -4px 0 12px; }
.ic-portal-table { margin-bottom: 14px; }
.ic-empty2 { color: #909399; font-size: 13px; margin: 8px 0 14px; }
.ic-add { border-top: 1px solid #ebeef5; padding-top: 12px; }
.ic-add-title { font-weight: 600; font-size: 13px; margin-bottom: 8px; color: #303133; }
</style>

<!-- The dialog is drawn under <body>, where the scoped rules above don't
     reach its own box. -->
<style>
.ic-detail-dialog { max-width: 96vw; }
.ic-detail-dialog .el-dialog__body { padding-top: 16px; padding-bottom: 10px; }
</style>
