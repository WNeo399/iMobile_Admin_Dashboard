<template>
    <!-- Several email addresses as tags (user 2026-12-31): type one and press
         Enter, or pick from `options` (the customer's own addresses in the
         Email Invoice dialog). v-model = array of addresses. -->
    <el-select :value="value" multiple filterable allow-create default-first-option :size="size"
        :placeholder="placeholder" :disabled="disabled" no-data-text="Type an address and press Enter"
        class="et-select" popper-class="et-popper" @change="onChange">
        <el-option v-for="o in options" :key="o" :label="o" :value="o" />
    </el-select>
</template>

<script>
export const EMAIL_RE = /^[^\s@<>,;"()]+@[^\s@<>,;"()]+\.[^\s@<>,;"()]+$/
// the first entry that is not an address, or ''
export const badEmail = list => (list || []).find(a => !EMAIL_RE.test(a)) || ''

export default {
    name: 'InflowEmailTags',
    props: {
        value: { type: Array, default: () => [] },
        options: { type: Array, default: () => [] },
        placeholder: { type: String, default: 'name@example.com' },
        size: { type: String, default: 'small' },
        disabled: { type: Boolean, default: false }
    },
    methods: {
        // "a@x.com, b@y.com" typed or pasted as one entry becomes two tags
        onChange(list) {
            const out = []
            const seen = {}
            for (const v of list || []) {
                for (const a of String(v || '').split(/[,;\s]+/).map(s => s.trim()).filter(Boolean)) {
                    const k = a.toLowerCase()
                    if (seen[k]) continue
                    seen[k] = true
                    out.push(a)
                }
            }
            this.$emit('input', out)
        }
    }
}
</script>

<style lang="scss" scoped>
.et-select { width: 100%; }
</style>
