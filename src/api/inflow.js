import request from '@/utils/request'

// InFlow — sales orders + customers.

export function getInflowOrders(query) {
  return request({ url: '/inflow/salesorders', method: 'get', params: query })
}

// Create a sales order from an uploaded item list (parsed to rows client-side).
export function createInflowOrder(data) {
  return request({ url: '/inflow/salesorders', method: 'post', data })
}

// The order number New Order starts with: the next ISO- number (a look —
// the number is taken when the order is saved).
export function getInflowNextOrderNumber() {
  return request({ url: '/inflow/salesorders/next-number', method: 'get' })
}

export function getInflowOrder(id) {
  return request({ url: `/inflow/salesorders/${id}`, method: 'get' })
}

// Delete an order made in the dashboard: no payment recorded, nothing dispatched.
export function deleteInflowOrder(id) {
  return request({ url: `/inflow/salesorders/${id}`, method: 'delete' })
}

// The remark of an order / a credit note — the dashboard's own note; '' removes it.
export function updateInflowOrderRemark(id, remark) {
  return request({ url: `/inflow/salesorders/${id}/remark`, method: 'put', data: { remark } })
}
// One order's payment terms, in days (10 / 15 / 30 / 60); '' = none
// Change one order's or credit note's discount rate (percent; '' or 0 = none):
// every line, the GST and the total are re-counted. Unpaid / unused only.
export function updateInflowOrderDiscount(id, discountPercent) {
  return request({ url: `/inflow/salesorders/${id}/discount`, method: 'put', data: { discountPercent } })
}
export function updateInflowPaymentTerms(id, paymentTermDays) {
  return request({ url: `/inflow/salesorders/${id}/payment-terms`, method: 'put', data: { paymentTermDays } })
}
export function updateInflowCreditRemark(id, remark) {
  return request({ url: `/inflow/creditnotes/${id}/remark`, method: 'put', data: { remark } })
}

// Credit notes — their own module (2026-12-30). A credit note is still a
// document of the orders' collection, so payments / statements read it as
// before; these are its own list, its detail, and making / deleting one.
// One made here is Pending — it gives no credit — until it is approved.
export function getInflowCreditNotes(query) {
  return request({ url: '/inflow/creditnotes', method: 'get', params: query })
}
export function getInflowCreditNote(id) {
  return request({ url: `/inflow/creditnotes/${id}`, method: 'get' })
}
// The next ICN- number (a look — it is taken when the credit note is saved).
export function getInflowNextCreditNumber() {
  return request({ url: '/inflow/creditnotes/next-number', method: 'get' })
}
// lines: [{ imbSku, description }] → per line { ordered: true | false | null, by, item, listPrice }, and priceList
// A read sent as a POST (the lines are its body): asked again and again while
// the lines are typed, so the request layer's "same POST twice within a second"
// refusal is switched off for it.
export function checkInflowCreditLines(customerName, lines) {
  return request({ url: '/inflow/creditnotes/check', method: 'post', data: { customerName, lines }, headers: { repeatSubmit: false } })
}
export function createInflowCreditNote(data) {
  return request({ url: '/inflow/creditnotes', method: 'post', data })
}
export function deleteInflowCreditNote(id) {
  return request({ url: `/inflow/creditnotes/${id}`, method: 'delete' })
}
// Needs inflow:credit:approve.
export function approveInflowCreditNote(id) {
  return request({ url: `/inflow/creditnotes/${id}/approve`, method: 'post' })
}

// Rename an order's invoice number (fix a typo / realign with InFlow).
export function updateInflowInvoiceNumber(id, invoiceNumber) {
  return request({ url: `/inflow/salesorders/${id}/invoice-number`, method: 'put', data: { invoiceNumber } })
}
// The order's custom number (2026-12-30): optional, the user's own number; '' removes it.
export function updateInflowCustomNumber(id, customNumber) {
  return request({ url: `/inflow/salesorders/${id}/custom-number`, method: 'put', data: { customNumber } })
}
// Line prices of an unpaid order (2026-12-18): { lines: [{ index, sku, unitPrice }], includeTax }
export function updateInflowOrderPrices(id, data) {
  return request({ url: `/inflow/salesorders/${id}/prices`, method: 'put', data })
}
// Change a dashboard-made order until it has a payment (2026-12-30): the whole
// new line list { updatedAt, lines: [{ key?, sku, imbSku, description, quantity,
// unitPrice }], includeTax, invoice?, invoiceDate? }. Its dispatch record follows.
export function updateInflowOrderLines(id, data) {
  return request({ url: `/inflow/salesorders/${id}/lines`, method: 'put', data, timeout: 60000 })
}
// The vendor's / customer's details on generated invoices (orders without an
// InFlow PDF), saved on their records. { vendor: { address, email, phone, abn },
// customer: { billingAddress, shippingAddress, contact, phone, paymentTerms } }
export function updateInflowInvoiceDetails(id, data) {
  return request({ url: `/inflow/salesorders/${id}/invoice-details`, method: 'put', data })
}

export function recordInflowPayment(id, data) {
  return request({ url: `/inflow/salesorders/${id}/payment`, method: 'post', data })
}

// Available credit notes (for this order's customer) that can be applied.
export function getInflowOrderCredits(id) {
  return request({ url: `/inflow/salesorders/${id}/credits`, method: 'get' })
}

export function deleteInflowPayment(id, paymentId) {
  return request({ url: `/inflow/salesorders/${id}/payment/${paymentId}`, method: 'delete' })
}

export function getInflowCustomers(query) {
  return request({ url: '/inflow/customers', method: 'get', params: query })
}

// Add / edit a customer: { name, phone, email, address, remark, priceList }
// (priceList = platinum | vip | svip | wholesale, or '' for none).
export function createInflowCustomer(data) {
  return request({ url: '/inflow/customers', method: 'post', data })
}

export function updateInflowCustomer(name, data) {
  return request({ url: `/inflow/customers/${encodeURIComponent(name)}`, method: 'put', data })
}

// The customer's price list and its rate (ex GST) per SKU, for New Order.
// → { priceList: { key, label } | null, prices: { sku: rate | null } }
export function getInflowCustomerPrices(customer, skus) {
  return request({ url: '/inflow/customer-prices', method: 'get', params: { customer, skus: (skus || []).join(',') } })
}

// Vendors (2026-12-29): each vendor's details for the invoices drawn in the
// dashboard — address, email, phone (Tel), mobile, bank, accountName, abn,
// bsb, acc — and new vendors for New Order to offer.
export function getInflowVendors() {
  return request({ url: '/inflow/vendors', method: 'get' })
}
export function createInflowVendor(data) {
  return request({ url: '/inflow/vendors', method: 'post', data })
}
export function updateInflowVendor(id, data) {
  return request({ url: `/inflow/vendors/${id}`, method: 'put', data })
}
export function deleteInflowVendor(id) {
  return request({ url: `/inflow/vendors/${id}`, method: 'delete' })
}
// A vendor's email settings (2026-12-29): the account its invoices are emailed
// from. { displayName, email, host, port, sslMode: 'explicit' | 'implicit',
// username, password } — a blank password keeps the saved one; the password
// never comes back (the vendor's `mail` carries hasPassword).
//
// The vendor's settings are the default every user sends from. `user` (a
// username) = that user's own mailbox for the vendor instead (2026-12-31);
// the answers then also carry `userMails`, the vendor's list of those.
const mailUser = user => (user ? { user } : undefined)
export function saveInflowVendorEmail(id, data, user) {
  return request({ url: `/inflow/vendors/${id}/email`, method: 'put', data, params: mailUser(user) })
}
// The staff who can email invoices: { users: [{ username, user, email }], me }
export function listInflowMailUsers() {
  return request({ url: '/inflow/mail-users', method: 'get' })
}
// {} signs in to the mail server and sends nothing; { to } sends a test email.
// Answers { ok, message, mail } either way.
export function testInflowVendorEmail(id, data, user) {
  return request({ url: `/inflow/vendors/${id}/email/test`, method: 'post', data: data || {}, params: mailUser(user), timeout: 90000 })
}
export function deleteInflowVendorEmail(id, user) {
  return request({ url: `/inflow/vendors/${id}/email`, method: 'delete', params: mailUser(user) })
}
// Email Invoice: what the dialog starts with (from, to, subject, body, fileName,
// source: 'inflow' | 'generated', log), then the send — { to, cc, subject, body,
// pdfBase64 } (pdfBase64 only when the browser draws the invoice).
export function getInflowOrderEmail(id) {
  return request({ url: `/inflow/salesorders/${id}/email`, method: 'get' })
}
export function sendInflowOrderEmail(id, data) {
  return request({ url: `/inflow/salesorders/${id}/email`, method: 'post', data, timeout: 120000 })
}

export function getInflowFilters() {
  return request({ url: '/inflow/filters', method: 'get' })
}

// SKU mapping (barcode → iMobile warehouse SKU, per invoice) + warehouse dispatch
export function uploadInflowSkuMap(id, rows) {
  return request({ url: `/inflow/salesorders/${id}/skumap`, method: 'post', data: { rows }, timeout: 60000 })
}
export function getInflowDispatch(query) {
  return request({ url: '/inflow/dispatch', method: 'get', params: query })
}
export function setInflowDispatchQty(id, data) {
  return request({ url: `/inflow/dispatch/${id}/qty`, method: 'post', data })
}
// Set the SKU on one barcode-less line only — no SKU Mapping record.
export function setInflowDispatchLineSku(id, data) {
  return request({ url: `/inflow/dispatch/${id}/line-sku`, method: 'post', data })
}
// Record one warehouse dispatch batch (scanned picks): { lines: [{lineIndex, qty}], type? }
export function createInflowDispatchBatch(id, data) {
  return request({ url: `/inflow/dispatch/${id}/batch`, method: 'post', data })
}
// Update a recorded batch's quantities (qty 0 removes a line; all-zero deletes the batch)
export function updateInflowDispatchBatch(id, batchNo, data) {
  return request({ url: `/inflow/dispatch/${id}/batch/${batchNo}`, method: 'put', data })
}
// Manually uploaded dispatch lists (Excel + hand-typed invoice #), linkable
// to a real sales order later.
export function createInflowDispatchUpload(data) {
  return request({ url: '/inflow/dispatch/manual', method: 'post', data, timeout: 60000 })
}
// Unlinked manual records — the Sales Orders page's Link Dispatch picker.
export function getInflowDispatchUploads(query) {
  return request({ url: '/inflow/dispatch/manual', method: 'get', params: query })
}
// Outstanding (not yet fulfilled) stock grouped by SKU across all dispatch records.
export function getInflowOwingStocks(query) {
  return request({ url: '/inflow/dispatch/owing', method: 'get', params: query })
}

// Global customer-barcode → iMobile-SKU mapping list (map once, applied to
// existing orders on save and to future orders at webhook ingest).
export function getInflowSkuMap(query) {
  return request({ url: '/inflow/skumap', method: 'get', params: query })
}
export function saveInflowSkuMapping(data) {
  return request({ url: '/inflow/skumap', method: 'post', data })
}
export function importInflowSkuMap(rows) {
  return request({ url: '/inflow/skumap/import', method: 'post', data: { rows }, timeout: 60000 })
}
export function deleteInflowSkuMapping(id) {
  return request({ url: `/inflow/skumap/${id}`, method: 'delete' })
}
// Bulk barcode → iMobile SKU lookup (completed mappings only).
export function resolveInflowSkuMap(barcodes) {
  return request({ url: '/inflow/skumap/resolve', method: 'post', data: { barcodes } })
}
// Mark the whole order as dispatched by hand: what is left goes out as one
// batch and no stock is deducted in Zoho.
export function markInflowOrderDispatched(id) {
  return request({ url: `/inflow/salesorders/${id}/mark-dispatched`, method: 'post' })
}
// The dispatch record linked to a sales order (or null).
// The PDA picks of one order and what was marked as dispatched by hand —
// for an order without a dispatch record (2026-12-31)
export function getInflowOrderPicks(id) {
  return request({ url: `/inflow/salesorders/${id}/picks`, method: 'get' })
}
export function getInflowOrderDispatch(id) {
  return request({ url: `/inflow/salesorders/${id}/dispatch`, method: 'get' })
}
// An old dispatch record without a sales order gets one: an order with its
// lines at price 0. { vendor, customerName?, invoiceNumber? }
// What an order's printed pick sheet shows: the lines left to pick, in shelf
// order, with their locations (2026-12-30)
export function getInflowOrderPickSheet(id) {
  return request({ url: `/inflow/salesorders/${id}/pick-sheet`, method: 'get' })
}
export function createInflowOrderFromDispatch(id, data) {
  return request({ url: `/inflow/dispatch/manual/${id}/order`, method: 'post', data, timeout: 60000 })
}
export function linkInflowDispatchUpload(id, data) {
  return request({ url: `/inflow/dispatch/manual/${id}/link`, method: 'post', data })
}
// Link/unlink a dispatch record to an existing customer ({ customerName } / { customerName: null })
// Rename a dispatch record's title (its hand-typed invoiceNumber).
export function renameInflowDispatchUpload(id, data) {
  return request({ url: `/inflow/dispatch/manual/${id}/title`, method: 'post', data })
}

export function setInflowDispatchCustomer(id, data) {
  return request({ url: `/inflow/dispatch/manual/${id}/customer`, method: 'post', data })
}
// The Spare Parts Purchase lines raised from a dispatch record (2026-10-14)
export function getInflowDispatchPoLines(id) {
  return request({ url: `/inflow/dispatch/${id}/po-lines`, method: 'get' })
}
// One of those lines in full, for the popup on the dispatch dialog
export function getInflowDispatchPoLine(id, orderNo) {
  return request({ url: `/inflow/dispatch/${id}/po-lines/${encodeURIComponent(orderNo)}`, method: 'get' })
}
// Oscar Mobile return-code prefix (supplier cards print SS-<prefix>-<barcode>)
export function setInflowDispatchReturnCode(id, data) {
  return request({ url: `/inflow/dispatch/manual/${id}/return-code`, method: 'post', data })
}
// The logged-in customer's own dispatch status (portal)
export function getMyInflowDispatch() {
  return request({ url: '/inflow/dispatch/mine', method: 'get' })
}
export function deleteInflowDispatchUpload(id) {
  return request({ url: `/inflow/dispatch/manual/${id}`, method: 'delete' })
}
// Close a dispatch record with quantity still undispatched (left as it is,
// no more dispatch) — { note? } — and reopen it.
export function closeInflowDispatch(id, note) {
  return request({ url: `/inflow/dispatch/${id}/close`, method: 'post', data: { note } })
}
export function reopenInflowDispatch(id) {
  return request({ url: `/inflow/dispatch/${id}/reopen`, method: 'post' })
}

// Customer portal management (admin). Device purchases are no longer linked
// per InFlow customer: the Devices Customer role links each login to a
// Refurbished customer on System → Users (2026-11-09).

// My Devices (Devices Customer role) — the linked Refurbished customer's orders.
export function getInflowStatementDevices() {
  return request({ url: '/inflow/statement/devices', method: 'get' })
}

// Live Blackbelt report for one of the caller's own purchased devices.
export function getMyDeviceReport(deviceId) {
  return request({ url: `/inflow/statement/devices/${deviceId}/report`, method: 'get' })
}

export function getInflowPortal(name) {
  return request({ url: `/inflow/customers/${encodeURIComponent(name)}/portal`, method: 'get' })
}
export function createInflowPortalUser(name, data) {
  return request({ url: `/inflow/customers/${encodeURIComponent(name)}/portal/users`, method: 'post', data })
}
export function updateInflowPortalUser(name, userId, data) {
  return request({ url: `/inflow/customers/${encodeURIComponent(name)}/portal/users/${userId}`, method: 'put', data })
}
export function deleteInflowPortalUser(name, userId) {
  return request({ url: `/inflow/customers/${encodeURIComponent(name)}/portal/users/${userId}`, method: 'delete' })
}

// Customer statement (inflow-customer portal)
export function getInflowStatement() {
  return request({ url: '/inflow/statement', method: 'get' })
}
export function getInflowStatementOrder(id) {
  return request({ url: `/inflow/statement/order/${id}`, method: 'get' })
}
// Dispatch record + batches for one of the customer's own orders (portal).
export function getInflowStatementOrderDispatch(id) {
  return request({ url: `/inflow/statement/order/${id}/dispatch`, method: 'get' })
}
// Admin viewing a specific customer's statement (from the Customer page)
export function getInflowCustomerStatement(name) {
  return request({ url: `/inflow/customers/${encodeURIComponent(name)}/statement`, method: 'get' })
}
// That customer's payments (cash and credit notes applied) and the credit it
// can still use — the Customer page's Payment Detail tab (2026-12-29)
export function getInflowCustomerPayments(name) {
  return request({ url: `/inflow/customers/${encodeURIComponent(name)}/payments`, method: 'get' })
}
