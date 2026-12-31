<!-- What the dispatch work screen sits in: its own dialog on the Order
     Dispatch page, or straight in the page (the order window's Dispatch
     tab, 2026-12-31). Inline, the title is left out — the order window
     already names the order. -->
<template>
    <div v-if="inline" class="dsh-inline">
        <slot />
        <div class="dsh-foot"><slot name="footer" /></div>
    </div>
    <el-dialog v-else v-bind="$attrs" v-on="$listeners">
        <template slot="title"><slot name="title" /></template>
        <slot />
        <template slot="footer"><slot name="footer" /></template>
    </el-dialog>
</template>

<script>
export default {
    name: 'InflowDispatchShell',
    inheritAttrs: false,
    props: { inline: { type: Boolean, default: false } }
}
</script>

<style scoped>
.dsh-foot { display: flex; justify-content: flex-end; align-items: center; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
.dsh-foot:empty { display: none; }
</style>
