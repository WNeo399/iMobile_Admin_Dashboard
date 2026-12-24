<template>
    <!--
        An existing product's details, prices and photos, edited in Zoho
        (2026-10-20 on Listing; its own component 2026-10-21 so Listing → New
        Products opens the same dialog). Read live: GET
        /new-products/items/:itemId (+ Price Monitoring's live prices with
        zoho:stock:edit); saved: only what changed — PUT /new-products/items/:itemId
        (one Zoho update), the prices (PUT /stock-monitor/prices/bulk), the
        photos (POST …/items/:itemId/photos). Around it, the brand's models,
        qualities, classifications and formulas: `context` from the page that
        has them (Listing), else GET /new-products/edit-context?brand=.
    -->
    <el-dialog :visible="visible" width="min(1040px, 96vw)" top="3vh" append-to-body
        :close-on-click-modal="false" custom-class="ped-dlg" @update:visible="v => $emit('update:visible', v)"
        @open="open" @closed="clearEditFiles(); clearNewVariants()">
        <div slot="title" class="pd-head">
            <span class="pd-head-icon"><line-icon name="pencil" /></span>
            <div class="pd-head-main">
                <div class="pd-head-title">{{ $tp(title) }}
                    <el-tag v-if="editItem && editItem.status && editItem.status !== 'active'" size="mini" type="info">{{ editItem.status }}</el-tag></div>
                <div v-if="editItem" class="pd-head-sub">
                    <b>{{ $tp('SKU {sku}', { sku: shownSku || '—' }) }}</b>
                    <span class="pd-meta">{{ $tp('Device Brand') }}: <b>{{ editItem.deviceBrand || '—' }}</b></span>
                    <span v-if="editItem.deviceSeries" class="pd-meta">{{ $tp('Device Series') }}: <b>{{ editItem.deviceSeries }}</b></span>
                </div>
            </div>
            <a v-if="editItem" class="pd-open" :href="zohoLink(editItem.itemId)" target="_blank" rel="noopener"><line-icon name="external" /><span>{{ $tp('Open in Zoho') }}</span></a>
        </div>

        <div v-loading="editLoading" class="spn-edit-body">
            <div v-if="editError" class="spn-none">{{ editError }}</div>
            <el-form v-if="editItem" label-position="top" size="small" class="spn-cf" @submit.native.prevent @paste.native="onEditPaste">
                <div class="spn-cf-main">
                    <form-card icon="book" :title="$tp('Basic Information')" :sub="$tp('Core product details and classification.')">
                    <el-form-item>
                        <span slot="label">{{ hasVariants ? $tp('Product name') : $tp('Item name') }} <span class="spn-req">*</span></span>
                        <el-input v-model="editForm.name" type="textarea" :autosize="{ minRows: 1, maxRows: 4 }" resize="none"
                            maxlength="200" show-word-limit class="spn-name" @keydown.native.enter.prevent />
                        <!-- a product with variants (2026-12-22): the PRODUCT's name — each
                             variant takes it with its own ending (-Black / [Black]) -->
                        <div v-if="hasVariants" class="pd-help">{{ $tp('The product name — each of its {n} variants takes it with its own ending, like {example}', { n: editItem.variants.items.length, example: variantNameExample }) }}</div>
                        <div v-else class="pd-help">{{ $tp('Product name as it will appear in inventory (max 200 characters).') }}</div>
                    </el-form-item>
                    <div v-if="misnamedVariants.length" class="spn-price-warn"><i class="el-icon-warning-outline" />
                        {{ $tp('{skus}: named differently from the product — saving renames them to match', { skus: misnamedVariants.map(v => v.sku).join(', ') }) }}</div>
                    <!-- the models in the name follow the Compatible Models (2026-10-20) -->
                    <div v-if="nameFollow.note === 'updated'" class="spn-follow"><i class="el-icon-refresh" />
                        {{ $tp('The models in the name follow the Compatible Models below.') }}
                        <el-button type="text" size="mini" @click="undoFollow">{{ $tp('Undo') }}</el-button></div>
                    <div v-else-if="nameFollow.note === 'manual'" class="spn-price-warn"><i class="el-icon-warning-outline" />
                        {{ $tp('This name has no "… Compatible …" — change the models in it by hand.') }}</div>
                    <div v-if="editForm.name.length > 200" class="spn-price-warn"><i class="el-icon-warning-outline" />
                        {{ $tp('{n} characters — Zoho takes 200 at most', { n: editForm.name.length }) }}</div>
                    <div class="spn-row">
                        <el-form-item class="spn-col">
                            <span slot="label">{{ $tp('Classification') }} <span class="spn-req">*</span></span>
                            <el-select v-model="editForm.classification" filterable style="width:100%" @change="onEditClassification">
                                <el-option v-for="c in ctx.classifications" :key="c.value" :label="classLabel(c.value)" :value="c.value" />
                            </el-select>
                        </el-form-item>
                        <el-form-item class="spn-col">
                            <span slot="label">{{ $tp('Sub Classification') }}
                                <el-tooltip :content="$tp('The ones Zoho items of this classification use; a new one can be typed.')" placement="top">
                                    <i class="el-icon-info spn-help" /></el-tooltip></span>
                            <el-select v-model="editForm.subClassification" filterable allow-create clearable default-first-option
                                :placeholder="$tp('None')" style="width:100%">
                                <el-option v-for="x in editSubOptions" :key="x" :label="x" :value="x" />
                            </el-select>
                        </el-form-item>
                    </div>
                    <div class="spn-row">
                        <el-form-item class="spn-col">
                            <span slot="label">{{ $tp('SKU') }}
                                <el-tooltip :content="$tp('Not changed here — it is on the labels and barcodes.')" placement="top">
                                    <i class="el-icon-info spn-help" /></el-tooltip></span>
                            <el-input :value="shownSku" disabled />
                        </el-form-item>
                        <el-form-item class="spn-col" :label="$tp('Quality')">
                            <el-select v-model="editForm.quality" clearable filterable :allow-create="!editQualityListed" default-first-option
                                :placeholder="$tp('None')" style="width:100%" @change="onEditQuality">
                                <el-option v-for="q in editQualityOptions" :key="q" :label="q" :value="q" />
                            </el-select>
                        </el-form-item>
                    </div>
                    <el-form-item>
                        <span slot="label">{{ $tp('Category') }} <span class="spn-req">*</span>
                            <el-tooltip :content="$tp('The store category the item is filed under.')" placement="top">
                                <i class="el-icon-info spn-help" /></el-tooltip></span>
                        <div class="spn-cat">
                            <!-- a hidden category can't be picked: its name shows until another is chosen -->
                            <el-cascader v-model="editForm.categoryId" :options="categoryTree" :props="CATEGORY_PROPS" :filter-method="categoryFilter"
                                filterable :placeholder="editItem.categoryName || $tp('Pick the category')" class="spn-cat-pick" />
                            <el-tooltip :content="$tp('Read the categories again from Zoho (after adding one on the Categories page)')" placement="top">
                                <el-button size="small" icon="el-icon-refresh" :loading="categoriesLoading" @click="loadCategories(true)" />
                            </el-tooltip>
                        </div>
                        <div v-if="model && model.categoryId && editForm.categoryId !== model.categoryId" class="spn-cat-hint">
                            {{ $tp('This model\'s category') }}: <el-button type="text" size="mini" @click="editForm.categoryId = model.categoryId">{{ categoryPathOf(model) }}</el-button></div>
                    </el-form-item>
                    </form-card>

                    <!-- the cost and prices: with the Price Monitoring right only, read live -->
                    <form-card v-if="editCanPrice" icon="coins" :title="$tp('Pricing')" :sub="$tp('Cost, selling price, and tier pricing with formula helpers.')"
                        :hint="$tp('Read live from Zoho. Only the prices you change are saved, as on Price Monitoring.')">
                        <div v-if="editPricesError" class="spn-price-warn"><i class="el-icon-warning-outline" /> {{ editPricesError }}</div>
                        <div v-loading="editPricesLoading">
                            <div class="spn-cost">
                                <div class="spn-price">
                                    <span class="spn-price-label">{{ $tp('Cost price') }}
                                        <el-tooltip :content="$tp('Zoho\'s purchase price — what the formula prices are worked out from.')" placement="top">
                                            <i class="el-icon-info spn-help" /></el-tooltip></span>
                                    <el-input-number v-model="editForm.cost" size="small" :min="0" :precision="2" :controls="false" class="spn-money"
                                        :disabled="!editPricesReady" style="width:100%" />
                                </div>
                                <div class="spn-price">
                                    <span class="spn-price-label">{{ $tp('Selling price') }}
                                        <el-tooltip :content="$tp('9999.99 is the usual placeholder until the price is set.')" placement="top">
                                            <i class="el-icon-info spn-help" /></el-tooltip></span>
                                    <el-input-number v-model="editForm.rate" size="small" :min="0" :precision="2" :controls="false" class="spn-money" style="width:100%" />
                                </div>
                                <el-button v-if="editFormulaOff && editPricesReady" size="small" class="pd-formula"
                                    @click="editForm.prices = { ...editFormula }"><line-icon name="calculator" /> {{ $tp('Use the formula prices') }}</el-button>
                            </div>
                            <div class="spn-prices">
                                <div v-for="p in PRICE_LISTS" :key="p.list" class="spn-price">
                                    <span class="spn-price-label">{{ p.label }}</span>
                                    <el-input-number v-model="editForm.prices[p.list]" size="small" :min="0" :precision="2" :controls="false" class="spn-money"
                                        :disabled="!editPricesReady" :placeholder="$tp('Not set')" style="width:100%" />
                                    <span v-if="editFormula && editOffFormula(p.list)" class="spn-ref" :title="$tp('Use the formula price')"
                                        @click="editForm.prices[p.list] = editFormula[p.list]">{{ $tp('Formula') }} ${{ editFormula[p.list].toFixed(2) }}</span>
                                </div>
                            </div>
                            <div v-for="w in editPriceWarnings" :key="w" class="spn-price-warn"><i class="el-icon-warning-outline" /> {{ w }}</div>
                        </div>
                    </form-card>

                    <form-card icon="phone" :title="$tp('Compatible Models')" :sub="$tp('Device models that this part is compatible with.')"
                        :hint="$tp('Goes into the Compatible Model field in Zoho. One item can fit several models — it then counts for each of them.')">
                    <!-- the brand's models on Listing, or typed ("A; B" adds both) -->
                    <el-form-item class="spn-fits-item">
                        <el-select v-model="editForm.compatibleModels" multiple filterable allow-create default-first-option style="width:100%"
                            :placeholder="$tp('Pick every model this part fits')" @change="onEditModels">
                            <el-option v-for="m in editModelOptions" :key="m" :label="m" :value="m" />
                        </el-select>
                    </el-form-item>
                    <div v-if="editDropsOpen" class="spn-price-warn"><i class="el-icon-warning-outline" />
                        {{ $tp('{model} is not on the list — this part will no longer show for it', { model: model.compatibleModel || model.model }) }}</div>
                    <div v-if="editModelsChanged" class="spn-cat-hint">{{ $tp('The Device Series follows the models when saved.') }}</div>
                    </form-card>
                </div>

                <!-- its photos and new ones in one list (2026-10-20): drag to
                     reorder, the first is the main image; the ones in Zoho
                     stay (removing needs a Zoho right we don't hold) -->
                <div class="spn-cf-side">
                    <form-card icon="image" :title="$tp('Photos')" :sub="$tp('Add product photos (up to {n}).', { n: editPhotoMax })" :count="editPhotos.length">
                        <span v-if="editPhotosChanged" slot="title" class="spn-photos-changed">{{ $tp('changed') }}</span>
                        <image-picker ref="editPhotoPicker" v-model="editPhotos" :max="editPhotoMax" :disabled="editSaving" :item-id="editItem.itemId" keep-saved compact />
                    </form-card>

                    <!-- its product's variants, and more added here (2026-10-30): a single
                         product becomes one with variants — this item keeps its stock
                         and store page, gets its own variant title, and its SKU takes
                         the suffix like every variant (user 2026-11-09) -->
                    <form-card v-if="editItem.variants" icon="layers" :title="$tp('Variants')" :sub="$tp('Other color/style variants of this item.')"
                        :hint="$tp('Each variant becomes its own Zoho item (its own SKU, stock and photos) under one product — the website shows them as options to pick.')"
                        :count="hasVariants ? editItem.variants.items.length : 0">
                        <!-- a single product: the switch, as on Create (user 2026-10-30) -->
                        <div v-if="!hasVariants" class="pd-switch">
                            <el-switch :value="variantMode" :disabled="variantsSaving" :active-text="$tp('This product has variants')" @change="onVariantMode" />
                        </div>
                        <div v-else class="pd-variants">
                            <div v-for="v in editItem.variants.items" :key="v.itemId" :class="['pd-variant', { current: v.itemId === editItem.itemId }]">
                                <variant-thumb :url="v.imageUrl" :name="v.variant" :item-id="v.itemId" />
                                <div class="pd-variant-text">
                                    <div class="pd-variant-name">{{ v.variant || '—' }}</div>
                                    <div class="pd-variant-sku">{{ v.sku }}</div>
                                </div>
                                <span v-if="v.itemId === editItem.itemId" class="pd-variant-this">{{ $tp('This item') }}</span>
                            </div>
                        </div>
                        <!-- a single product, switched on: two rows to fill in, the first is
                             this item (its SKU becomes SKU-title — user 2026-11-09) -->
                        <variant-rows v-if="hasVariants || variantMode" v-model="newVariants" :base-sku="editItem.variants.baseSku" :first-sku="hasVariants ? '' : editItem.sku"
                            :first-image="hasVariants ? '' : editMainPhoto" :first-item-id="editItem.itemId" :disabled="variantsSaving" :max="10" />
                        <div v-if="namedNewVariants.length" class="pd-add">
                            <el-tooltip :disabled="!editChangeCount" :content="$tp('Save the changes above first')" placement="top">
                                <span><el-button type="primary" plain size="small" icon="el-icon-plus" :loading="variantsSaving" :disabled="editSaving || editChangeCount > 0"
                                    @click="addVariants">{{ $tp('Add {n} variant(s) to Zoho', { n: namedNewVariants.length }) }}</el-button></span>
                            </el-tooltip>
                        </div>
                    </form-card>
                </div>
            </el-form>
        </div>

        <div slot="footer" class="pd-foot">
            <div :class="['pd-status', { changed: editChangeCount > 0 }]">
                <i v-if="editSummary" :class="editChangeCount ? 'el-icon-edit-outline' : 'el-icon-success'" /><span>{{ editSummary }}</span>
            </div>
            <!-- the host's own buttons (New Products: Approve) -->
            <slot name="footer-extra" :item="editItem" :changed="editChangeCount > 0" />
            <el-button size="small" :disabled="editSaving" @click="$emit('update:visible', false)">{{ $tp('Cancel') }}</el-button>
            <el-button type="primary" size="small" icon="el-icon-check" :loading="editSaving" :disabled="editLoading || !editChangeCount"
                @click="saveEdit">{{ $tp('Save to Zoho') }}</el-button>
        </div>
    </el-dialog>
</template>

<script>
import ImagePicker from '@/views/zohoInventory/components/ImagePicker'
import VariantRows from './VariantRows'
import VariantThumb from './VariantThumb'
import FormCard from './FormCard'
import LineIcon from './LineIcon'
import { hasPermission } from '@/utils/permission'
import { getNewProductItem, updateNewProductItem, saveNewProductItemPhotos, addNewProductVariants, getNewProductEditContext, newProductCategories } from '@/api/sparePartsPurchase'
import { getStockItemPrices, pushStockItemPrices } from '@/api/stockMonitor'
import {
    zohoLink, formulaPricesFor, priceFamilyOf, CATEGORY_PROPS, categoryIndex, pickableCategories as pickableOf, categoryTreeOf, categoryPathIn, categoryFilter,
    fitKey, PRICE_LISTS, blankPrices, samePrice, swapModelsInName, blankFollow, modelsNamePartFor, withQualityTag, priceWarningsFor, blankVariant
} from '../shared'

const CLASS_LABELS = { BackCover: 'Back Cover', '': 'Unclassified' }
const blankEditForm = () => ({ name: '', quality: '', classification: '', subClassification: '', categoryId: '', compatibleModels: [], rate: undefined, cost: undefined, prices: blankPrices() })
const blankContext = () => ({ brand: '', brands: [], rows: [], qualities: [], qualitiesByClass: {}, classifications: [], priceFamilies: {}, priceFormulas: {} })
// the store categories and each brand's context, kept a while for the next product
const CATEGORIES_TTL = 10 * 60 * 1000
const CONTEXT_TTL = 5 * 60 * 1000
const cache = { categories: [], categoriesAt: 0, contexts: {} }

export default {
    name: 'ProductEditDialog',
    components: { ImagePicker, VariantRows, VariantThumb, FormCard, LineIcon },
    props: {
        visible: { type: Boolean, default: false },
        itemId: { type: String, default: '' },
        title: { type: String, default: 'Edit in Zoho Inventory' },
        // the page's own { brands, rows, qualities, qualitiesByClass, classifications,
        // priceFamilies, priceFormulas } (Listing); null = read for `brand`
        context: { type: Object, default: null },
        // the item's Device Brand, for that read
        brand: { type: String, default: '' },
        // Listing: the model open on the page ("This model's category", the part leaving it)
        model: { type: Object, default: null }
    },
    data() {
        return {
            PRICE_LISTS,
            CATEGORY_PROPS,
            ownContext: blankContext(),
            categories: cache.categories,
            categoriesLoading: false,
            // the item as Zoho has it, the form, and what was loaded into it (to send only what changed)
            editLoading: false,
            editError: '',
            editItem: null,
            editForm: blankEditForm(),
            editOrig: blankEditForm(),
            editAppliedQuality: '',
            editServerCanPrice: false,
            editPricesLoading: false,
            editPricesReady: false,
            editPricesError: '',
            // the photos: the item's ({ key "d:<id>", id, url, name }) and new ones ({ key, file, url }), in order
            editPhotos: [],
            editPhotosOrig: '',
            editSaving: false,
            editSeq: 0,
            // more variants for its product (2026-10-30): the rows (components/VariantRows) —
            // a single product's first row is this item itself
            newVariants: [],
            // a single product: its Variants switch (off until turned on)
            variantMode: false,
            variantsSaving: false,
            // the name following the Compatible Models
            nameFollow: blankFollow()
        }
    },
    computed: {
        ctx() {
            return this.context || this.ownContext
        },
        categoryById() {
            return categoryIndex(this.categories)
        },
        // the categories that can be picked: shown on the store — a hidden one is left out with everything under it
        categoryTree() {
            return categoryTreeOf(pickableOf(this.categories, this.categoryById))
        },
        // prices: the Price Monitoring right (the server agrees when it reads the item)
        editCanPrice() {
            return this.can('zoho:stock:edit') && this.editServerCanPrice
        },
        editSubOptions() {
            const c = (this.ctx.classifications || []).find(x => x.value === this.editForm.classification)
            const list = c ? c.subs.map(x => x.value) : []
            const cur = this.editOrig.subClassification
            return cur && this.editForm.classification === this.editOrig.classification && !list.includes(cur) ? [cur, ...list] : list
        },
        editQualityListed() {
            const list = this.editForm.classification && (this.ctx.qualitiesByClass || {})[this.editForm.classification]
            return list && list.length ? list : null
        },
        // its classification's qualities (or every one in use), its own kept in the list
        editQualityOptions() {
            const list = this.editQualityListed || (this.ctx.qualities || []).filter(Boolean)
            const cur = this.editOrig.quality
            return cur && !list.includes(cur) ? [cur, ...list] : list
        },
        // Listing's brand of the item (its Device Brand), else the open model's / the one read
        // — a Device Brand several share (Other: ASUS, Vivo, …, 2026-12-24) by the item's Device Series
        editBrand() {
            const dev = String((this.editItem && this.editItem.deviceBrand) || this.brand || '').toLowerCase()
            const same = (this.ctx.brands || []).filter(b => b.deviceBrand && b.deviceBrand.toLowerCase() === dev)
            const series = String((this.editItem && this.editItem.deviceSeries) || '').split(';').map(x => x.trim().toLowerCase()).filter(Boolean)
            const pick = same.length > 1 || same.some(b => b.onlySeries)
                ? same.find(b => (b.onlySeries || []).some(x => series.includes(String(x).toLowerCase()))) || same.find(b => !b.onlySeries)
                : same[0]
            if (pick) return pick.value
            if (same.length) return this.model && same.some(b => b.value === this.model.brand) ? this.model.brand : ''
            return this.model ? this.model.brand : this.ctx.brand || ''
        },
        // the brand's models on Listing (their Compatible Model) — with the
        // page's brands-and-models list (ctx.catalogModels, iMobile Listing since
        // 2026-12-23) every model the item's Device Brand has — and the ones the item lists
        editModelOptions() {
            const own = (this.ctx.rows || []).filter(r => r.brand === this.editBrand).map(r => r.compatibleModel)
            const cat = this.ctx.catalogModels ? this.ctx.catalogModels(String((this.editItem && this.editItem.deviceBrand) || '')) : []
            const seen = new Set()
            const list = own.concat(cat).filter(m => m && !seen.has(fitKey(m)) && seen.add(fitKey(m)))
                .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
            const have = new Set(list.map(fitKey))
            return [...this.editForm.compatibleModels.filter(m => !have.has(fitKey(m))), ...list]
        },
        editModelsChanged() {
            return this.editForm.compatibleModels.join('; ') !== this.editOrig.compatibleModels.join('; ')
        },
        // the open model is off the list (the part leaves this model)
        editDropsOpen() {
            return !!this.editItem && !!this.model && !this.editForm.compatibleModels.some(m => this.isOpenModel(m))
        },
        editPriceFamily() {
            return priceFamilyOf({ quality: this.editForm.quality, name: this.editForm.name, family: (this.ctx.priceFamilies || {})[this.editForm.classification], classification: this.editForm.classification, subClassification: this.editForm.subClassification })
        },
        editFormula() {
            return formulaPricesFor(this.editForm.cost, (this.ctx.priceFormulas || {})[this.editPriceFamily])
        },
        editFormulaOff() {
            return !!this.editFormula && PRICE_LISTS.some(p => this.editOffFormula(p.list))
        },
        editPriceWarnings() {
            return this.editCanPrice && this.editPricesReady ? priceWarningsFor(this.editForm.prices, this.editForm.cost, this.$tp.bind(this)) : []
        },
        // the item's fields that differ from Zoho's (what PUT /items/:id gets)
        editFieldChanges() {
            const f = this.editForm
            const o = this.editOrig
            const out = {}
            const name = String(f.name || '').replace(/\s+/g, ' ').trim()
            // a product with variants: its name, for all of them — also sent to
            // bring a variant named differently back in line
            if (this.hasVariants) {
                if (name !== o.name || this.misnamedVariants.length) out.productName = name
            } else if (name !== o.name) out.name = name
            if ((f.quality || '') !== o.quality) out.quality = f.quality || ''
            if (f.classification !== o.classification) out.classification = f.classification
            const sub = String(f.subClassification || '').trim()
            if (sub !== o.subClassification) out.subClassification = sub
            if (f.categoryId && f.categoryId !== o.categoryId) out.categoryId = f.categoryId
            if (this.editModelsChanged) out.compatibleModels = [...f.compatibleModels]
            if (this.editCanPrice && f.rate != null && f.rate !== '' && !samePrice(f.rate, o.rate)) out.rate = Number(f.rate)
            return out
        },
        // the cost and price lists that differ (Price Monitoring's bulk route); a blank stays as it is
        editPriceChanges() {
            if (!this.editCanPrice || !this.editPricesReady || !this.editItem) return []
            const out = []
            const itemId = this.editItem.itemId
            for (const { list } of PRICE_LISTS) {
                const v = this.editForm.prices[list]
                if (v != null && v !== '' && !samePrice(v, this.editOrig.prices[list])) out.push({ itemId, list, rate: Number(v) })
            }
            const c = this.editForm.cost
            if (c != null && c !== '' && !samePrice(c, this.editOrig.cost)) out.push({ itemId, list: 'purchase', rate: Number(c) })
            return out
        },
        // new photos, or the item's in another order
        editPhotosChanged() {
            return this.editPhotos.some(p => p.file) || this.editPhotos.filter(p => !p.file).map(p => p.id).join(',') !== this.editPhotosOrig
        },
        // Zoho keeps up to 15 photos an item; 10 new at a time
        editPhotoMax() {
            const saved = this.editPhotos.filter(p => !p.file).length
            return Math.max(saved, Math.min(15, saved + 10))
        },
        // the item's main photo (a single product's first variant row shows it)
        editMainPhoto() {
            return this.editPhotos.length ? this.editPhotos[0].url : ''
        },
        // its product has variants already (an attribute in Zoho)
        hasVariants() {
            const v = this.editItem && this.editItem.variants
            return !!(v && v.attribute)
        },
        // the SKU shown: a variant's product SKU (22683, not 22683-Black)
        shownSku() {
            if (!this.editItem) return ''
            return (this.hasVariants && this.editItem.variants.baseSku) || this.editItem.sku
        },
        // variants whose name is not the product name + their ending
        misnamedVariants() {
            return (this.hasVariants && this.editItem.variants.misnamed) || []
        },
        // the help text: this item as it will be named
        variantNameExample() {
            const v = this.editItem && this.editItem.variants
            if (!v) return ''
            const me = v.items.find(i => i.itemId === this.editItem.itemId) || v.items[0] || {}
            const opt = String(me.variant || '')
            const name = String(me.name || '')
            const ending = name.endsWith(' [' + opt + ']') ? ' [' + opt + ']' : '-' + opt
            return String(this.editForm.name || '').replace(/\s+/g, ' ').trim() + ending
        },
        // the rows that become new items — a single product's first row is this item
        addedRows() {
            return this.hasVariants ? this.newVariants : this.newVariants.slice(1)
        },
        namedNewVariants() {
            return this.addedRows.filter(c => String(c.name || '').trim())
        },
        editChangeCount() {
            return Object.keys(this.editFieldChanges).length + this.editPriceChanges.length + (this.editPhotosChanged ? 1 : 0)
        },
        // the footer: what Save will do
        editSummary() {
            if (this.editLoading || !this.editItem) return ''
            const bits = []
            const fields = Object.keys(this.editFieldChanges).length + this.editPriceChanges.length
            if (fields) bits.push(this.$tp('{n} change(s)', { n: fields }))
            const added = this.editPhotos.filter(p => p.file).length
            if (added) bits.push(this.$tp('{n} photo(s) to add', { n: added }))
            else if (this.editPhotosChanged) bits.push(this.$tp('photos reordered'))
            return bits.length ? bits.join(' · ') : this.$tp('Nothing changed yet')
        }
    },
    methods: {
        zohoLink,
        categoryFilter,
        can(p) {
            return hasPermission(this.$store.getters.permissions, p)
        },
        // the server's own reason first, not axios' "Request failed with status code 400"
        msg(e, fallback) {
            return (e && e.response && e.response.data && e.response.data.message) || (e && e.message) || fallback
        },
        classLabel(c) {
            return this.$tp(CLASS_LABELS[c] || c)
        },
        categoryPathOf(row) {
            if (!row || !row.categoryId) return ''
            return (this.categoryById[row.categoryId] && categoryPathIn(this.categoryById, row.categoryId)) || row.categoryPath || row.categoryName || row.categoryId
        },
        async loadCategories(refresh) {
            if (this.categoriesLoading) return
            this.categoriesLoading = true
            try {
                const r = await newProductCategories(refresh)
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                cache.categories = r.categories || []
                cache.categoriesAt = Date.now()
                this.categories = cache.categories
            } catch (e) {
                this.$message.warning(this.msg(e, this.$tp('Could not read the categories from Zoho Commerce')))
            } finally {
                this.categoriesLoading = false
            }
        },
        // the brand's context when the page has none (kept a few minutes)
        async loadContext(brand) {
            const key = String(brand || '').toLowerCase()
            const hit = cache.contexts[key]
            if (hit && Date.now() - hit.at < CONTEXT_TTL) return hit.ctx
            const r = await getNewProductEditContext(brand)
            if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
            const ctx = { ...blankContext(), ...r }
            cache.contexts[key] = { ctx, at: Date.now() }
            return ctx
        },
        // a model name is the open model (its name, Compatible Model or another name)
        isOpenModel(m) {
            const k = fitKey(m)
            return !!this.model && !!k && [this.model.model, this.model.compatibleModel, ...(this.model.aliases || [])].some(x => fitKey(x) === k)
        },
        withQuality(name, quality, applied) {
            return withQualityTag(name, quality, applied, this.ctx.qualities)
        },
        // Open: the item live from Zoho, and — with the price right — its cost
        // and four price lists (Price Monitoring's live read)
        async open() {
            const seq = ++this.editSeq
            this.clearEditFiles()
            this.clearNewVariants()
            this.variantMode = false
            this.editPhotosOrig = ''
            this.editItem = null
            this.editError = ''
            this.editForm = blankEditForm()
            this.editOrig = blankEditForm()
            this.editPricesReady = false
            this.editPricesError = ''
            this.nameFollow = blankFollow()
            this.editLoading = true
            if (!this.itemId) { this.editError = this.$tp('No product picked'); this.editLoading = false; return }
            if (!cache.categories.length || Date.now() - cache.categoriesAt > CATEGORIES_TTL) this.loadCategories()
            else this.categories = cache.categories
            try {
                const [r, ctx] = await Promise.all([
                    getNewProductItem(this.itemId),
                    this.context ? null : this.loadContext(this.brand).catch(() => null)
                ])
                if (seq !== this.editSeq) return
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                if (!this.context) this.ownContext = ctx || blankContext()
                const x = r.item
                this.editServerCanPrice = !!r.canPrice
                // a variant shows its PRODUCT's name (2026-12-22): saved for every variant
                const ofProduct = !!(x.variants && x.variants.attribute)
                const form = {
                    name: (ofProduct ? x.variants.productName : x.name) || '',
                    quality: x.quality || '',
                    classification: x.classification || '',
                    subClassification: x.subClassification || '',
                    categoryId: x.categoryId || '',
                    compatibleModels: [...(x.compatibleModels || [])],
                    rate: x.rate == null ? undefined : x.rate,
                    cost: undefined,
                    prices: blankPrices()
                }
                this.editOrig = JSON.parse(JSON.stringify(form))
                this.editForm = form
                this.editAppliedQuality = form.quality
                this.editItem = x
                this.editPhotos = (x.photos || []).map(p => ({ key: 'd:' + p.id, id: p.id, url: p.url, name: p.name }))
                this.editPhotosOrig = (x.photos || []).map(p => p.id).join(',')
                this.nameFollow = { ...blankFollow(), part: modelsNamePartFor(this.ctx.brands, this.ctx.rows, this.editBrand, form.compatibleModels) }
                if (this.editCanPrice) this.loadEditPrices(seq, x.itemId)
            } catch (e) {
                if (seq === this.editSeq) this.editError = this.msg(e, this.$tp('Could not read the item from Zoho'))
            } finally {
                if (seq === this.editSeq) this.editLoading = false
            }
        },
        async loadEditPrices(seq, itemId) {
            this.editPricesLoading = true
            try {
                const r = await getStockItemPrices(itemId)
                if (seq !== this.editSeq) return
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                const prices = blankPrices()
                for (const { list } of PRICE_LISTS) prices[list] = r.prices && r.prices[list] != null ? r.prices[list] : undefined
                const cost = r.purchasePrice != null ? r.purchasePrice : undefined
                this.editOrig.prices = { ...prices }
                this.editOrig.cost = cost
                this.editForm.prices = { ...prices }
                this.editForm.cost = cost
                this.editPricesReady = true
            } catch (e) {
                if (seq === this.editSeq) this.editPricesError = this.msg(e, this.$tp('Could not read the prices from Zoho — they are not changed here'))
            } finally {
                if (seq === this.editSeq) this.editPricesLoading = false
            }
        },
        editOffFormula(list) {
            const v = this.editForm.prices[list]
            return v == null || v === '' || Math.abs(Number(v) - this.editFormula[list]) > 0.004
        },
        onEditClassification() {
            const f = this.editForm
            if (f.subClassification && !this.editSubOptions.includes(f.subClassification)) f.subClassification = ''
            if (f.quality && this.editQualityListed && !this.editQualityListed.includes(f.quality)) {
                f.quality = ''
                this.onEditQuality('')
            }
        },
        // the quality's [tag] on the name follows it, as in the create dialog
        onEditQuality(q) {
            this.editForm.name = this.withQuality(this.editForm.name, q || '', this.editAppliedQuality)
            this.editAppliedQuality = q || ''
        },
        // picked or typed: "A; B" becomes two, the same model twice (any case) once
        onEditModels(list) {
            const out = []
            for (const raw of list || []) {
                for (const part of String(raw).split(';')) {
                    const m = part.trim().replace(/\s+/g, ' ')
                    if (!m) continue
                    if (m.length > 80) { this.$message.warning(this.$tp('A model name is 80 characters at most')); continue }
                    if (!out.some(x => x.toLowerCase() === m.toLowerCase())) out.push(m)
                }
            }
            this.editForm.compatibleModels = out
            this.followModels()
        },
        // the models changed: the name follows (swapModelsInName) — the name it
        // had is kept for Undo — or a note says to change it by hand
        followModels() {
            const form = this.editForm
            const st = this.nameFollow
            const part = modelsNamePartFor(this.ctx.brands, this.ctx.rows, this.editBrand, form.compatibleModels)
            if (!part) return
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
        undoFollow() {
            const st = this.nameFollow
            if (st.undo == null) return
            this.editForm.name = this.withQuality(st.undo, this.editForm.quality || '', this.editAppliedQuality)
            this.nameFollow = blankFollow()
        },
        onEditPaste(e) {
            const files = Array.from((e.clipboardData && e.clipboardData.files) || []).filter(x => /^image\//i.test(x.type))
            if (!files.length || !this.$refs.editPhotoPicker) return
            e.preventDefault()
            this.$refs.editPhotoPicker.add(files.map((raw, i) => raw.name && raw.name !== 'image.png'
                ? raw : new File([raw], `screenshot-${Date.now() + i}.png`, { type: raw.type })))
        },
        clearEditFiles() {
            for (const x of this.editPhotos) { if (x.file && x.url && x.url.startsWith('blob:')) { try { URL.revokeObjectURL(x.url) } catch (e) { /* ignore */ } } }
            this.editPhotos = []
        },
        clearNewVariants() {
            for (const c of this.newVariants) {
                for (const f of c.files) { if (f.file && f.url && f.url.startsWith('blob:')) { try { URL.revokeObjectURL(f.url) } catch (e) { /* ignore */ } } }
            }
            this.newVariants = []
        },
        // A single product's switch: on → two rows (the first is this item);
        // off → the rows go (asked first when filled in) — as on Create
        async onVariantMode(on) {
            if (on) {
                this.variantMode = true
                if (!this.newVariants.length) this.newVariants = [blankVariant(), blankVariant()]
                return
            }
            if (this.newVariants.some(c => String(c.name || '').trim() || c.files.length)) {
                try {
                    await this.$confirm(this.$tp('Turn Variants off? The variants and their photos are taken out of the dialog.'), this.$tp('Variants'),
                        { type: 'warning', confirmButtonText: this.$tp('Turn off'), cancelButtonText: this.$tp('Keep') })
                } catch (e) { return }
            }
            this.clearNewVariants()
            this.variantMode = false
        },
        // Add the new variants to this item's product in Zoho (asked first —
        // they are made there now), then read the item again to show them
        async addVariants() {
            if (!this.editItem || this.variantsSaving || this.editChangeCount) return
            const warn = (text, v) => this.$message.warning(this.$tp(text, v))
            const clean = s => String(s || '').replace(/\s+/g, ' ').trim()
            if (this.newVariants.some(c => !clean(c.name) && c.files.length)) return warn('Name every variant that has photos')
            const named = this.namedNewVariants.map(c => ({ ...c, name: clean(c.name) }))
            const ownRow = this.hasVariants ? null : this.newVariants[0]
            const own = ownRow ? clean(ownRow.name) : ''
            if (ownRow && !own) return warn('Fill in the first variant — it is this item (e.g. Black)')
            const taken = new Set([...this.editItem.variants.items.map(v => clean(v.variant).toLowerCase()), own.toLowerCase()].filter(Boolean))
            for (const c of named) {
                if (/[[\]]/.test(c.name)) return warn('{variant}: a variant can\'t contain [ or ]', { variant: c.name })
                if (taken.has(c.name.toLowerCase())) return warn('{variant} is in the list twice', { variant: c.name })
                taken.add(c.name.toLowerCase())
            }
            if (/[[\]]/.test(own)) return warn('{variant}: a variant can\'t contain [ or ]', { variant: own })
            const base = this.editItem.variants.baseSku
            const skus = named.map(c => `${base}-${c.name}`).join(', ')
            const text = this.hasVariants
                ? this.$tp('Add {n} variant(s) to "{product}" in Zoho now? New SKUs: {skus}.', { n: named.length, product: this.editItem.variants.productName, skus })
                : this.$tp('Make {product} a product with variants? This item becomes {own} and its SKU changes from {sku} to {newSku} (reprint any labels with {sku}); {n} new variant(s) are made in Zoho now: {skus}', { product: this.editItem.variants.productName, own, sku: this.editItem.sku, newSku: `${this.editItem.sku}-${own}`, n: named.length, skus })
            try {
                await this.$confirm(text, this.$tp('Add variants'), { type: 'warning', confirmButtonText: this.$tp('Add to Zoho'), cancelButtonText: this.$tp('Cancel') })
            } catch (e) { return }
            const data = new FormData()
            data.append('variants', JSON.stringify(named.map(c => ({ name: c.name }))))
            if (own) data.append('itemVariant', own)
            // the first row's photos go on this item, each other row's on its new item
            const photos = [...(ownRow ? [{ ...ownRow, name: own }] : []), ...named].flatMap(c => c.files.filter(f => f.file).map(f => ({ f, variant: c.name })))
            photos.forEach(x => data.append('images', x.f.file, x.f.file.name))
            data.append('photoVariants', JSON.stringify(photos.map(x => x.variant)))
            const itemId = this.editItem.itemId
            const sku = this.editItem.sku
            this.variantsSaving = true
            try {
                const r = await addNewProductVariants(itemId, data)
                if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                const made = (r.added || []).map(a => a.sku).join(', ')
                this.$message.success(this.$tp('Added to Zoho: {skus}', { skus: made }) +
                    (r.skuRenamed ? ' · ' + this.$tp('{from} is now {to}', { from: r.skuRenamed.from, to: r.skuRenamed.to }) : ''))
                if ((r.problems || []).length) {
                    this.$alert(this.$tp('The variants were added, but some of it did not save: {list}. Fix it from Listing → Edit, Missing Images or Price Monitoring.', { list: r.problems.join('; ') }),
                        this.$tp('Check the new variants'), { type: 'warning' })
                }
                this.$emit('saved', { itemId, sku: r.skuRenamed ? r.skuRenamed.to : sku, done: [this.$tp('variants')], failed: r.problems || [] })
                // read again: the variants as Zoho has them now
                this.open()
            } catch (e) {
                this.$message.error(this.msg(e, this.$tp('Zoho did not add the variants')))
            } finally {
                this.variantsSaving = false
            }
        },
        // Save: the item's fields (one Zoho update), then the prices, then the
        // photos — a step that fails is said so; the ones before it are saved
        async saveEdit() {
            if (!this.editItem || this.editSaving || !this.editChangeCount) return
            const fields = this.editFieldChanges
            if (fields.name !== undefined && fields.name.length < 5) return this.$message.warning(this.$tp('Item name is too short'))
            if (fields.productName !== undefined && fields.productName.length < 5) return this.$message.warning(this.$tp('Item name is too short'))
            if (fields.compatibleModels && !fields.compatibleModels.length) {
                try {
                    await this.$confirm(this.$tp('Save with no models? The part will not show for any model on this page.'), this.$tp('Compatible Models'),
                        { type: 'warning', confirmButtonText: this.$tp('Save to Zoho'), cancelButtonText: this.$tp('Cancel') })
                } catch (e) { return }
            }
            const itemId = this.editItem.itemId
            const sku = this.shownSku
            const prices = this.editPriceChanges
            const photos = this.editPhotosChanged ? this.editPhotos.slice() : null
            const done = []
            const failed = []
            this.editSaving = true
            try {
                if (Object.keys(fields).length) {
                    try {
                        const r = await updateNewProductItem(itemId, fields)
                        if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                        done.push(this.$tp('details'))
                        // the item is renamed; the store product's own name can still fail
                        if (r.store && r.store.error) failed.push(this.$tp('store product name: {error}', { error: r.store.error }))
                        // a product with variants: the product, then each variant (2026-12-22)
                        if (r.product && r.product.product && r.product.product.error) failed.push(this.$tp('product name: {error}', { error: r.product.product.error }))
                        const notRenamed = ((r.product && r.product.items) || []).filter(i => i.error)
                        if (notRenamed.length) failed.push(this.$tp('{skus} not renamed: {error}', { skus: notRenamed.map(i => i.sku).join(', '), error: notRenamed[0].error }))
                    } catch (e) {
                        // nothing else is sent: the dialog stays open to fix it
                        this.$message.error(this.msg(e, this.$tp('Zoho did not update the item')))
                        return
                    }
                }
                if (prices.length) {
                    try {
                        const r = await pushStockItemPrices(prices)
                        const bad = ((r && r.results) || []).filter(x => !x.ok)
                        if (!r || r.success === false || bad.length) {
                            const names = (bad.length ? bad : prices).map(x => x.list === 'purchase' ? this.$tp('Cost price') : (PRICE_LISTS.find(p => p.list === x.list) || { label: x.list }).label)
                            failed.push(this.$tp('prices: {lists}', { lists: names.join(', ') }))
                        } else done.push(this.$tp('prices'))
                    } catch (e) {
                        failed.push(this.$tp('prices: {lists}', { lists: this.msg(e, '') }))
                    }
                }
                if (photos) {
                    // the new files, and the whole list's order ("d:<id>" / "n:<i>") — the first is the main image
                    try {
                        const fresh = photos.filter(p => p.file)
                        const data = new FormData()
                        fresh.forEach(p => data.append('images', p.file, p.file.name))
                        data.append('order', JSON.stringify(photos.map(p => (p.file ? 'n:' + fresh.indexOf(p) : 'd:' + p.id))))
                        const r = await saveNewProductItemPhotos(itemId, data)
                        if (!r || r.success === false) throw new Error((r && r.message) || 'Failed')
                        done.push(fresh.length ? this.$tp('{n} photo(s)', { n: fresh.length }) : this.$tp('photo order'))
                    } catch (e) {
                        failed.push(this.$tp('photos: {error}', { error: this.msg(e, '') }))
                    }
                }
                if (failed.length) this.$message.warning(this.$tp('{sku}: not saved — {what}', { sku, what: failed.join('; ') }))
                if (done.length) this.$message.success(this.$tp('{sku} saved to Zoho: {what}', { sku, what: done.join(', ') }))
                this.$emit('update:visible', false)
                this.$emit('saved', { itemId, sku, done, failed })
            } finally {
                this.editSaving = false
            }
        }
    }
}
</script>

<style lang="scss" scoped>
@import '../productDialog.scss';

.spn-edit-body { min-height: 120px; }
.spn-none { padding: 14px 12px; font-size: 12px; color: #b88230; }
</style>

<style lang="scss">
/* appended to <body>, and Listing's Create dialog too: its body scrolls, the footer stays */
.ped-dlg { display: flex; flex-direction: column; max-height: 94vh; margin-bottom: 0 !important; border-radius: 14px; overflow: hidden;
    .el-dialog__header { padding: 12px 20px; border-bottom: 1px solid #e9edf3; }
    .el-dialog__headerbtn { top: 24px; right: 20px; font-size: 18px; .el-dialog__close { color: #3b4a63; } }
    .el-dialog__body { flex: 1; min-height: 0; overflow: auto; padding: 12px 20px; word-break: normal; }
    .el-dialog__footer { padding: 10px 20px; border-top: 1px solid #e9edf3; } }
</style>
