<template>
    <div class="app-container">
        <template v-if="preview">
            <p>{{ $tp('iMobile Warehouse Staff land straight on the PDA picking page.') }}</p>
            <el-button type="primary" icon="el-icon-mobile" @click="$router.push('/pick')">{{ $tp('Open picking page') }}</el-button>
        </template>
        <span v-else><i class="el-icon-loading" /> {{ $tp('Opening the picking page…') }}</span>
    </div>
</template>

<script>
// iMobile Warehouse Staff (2026-11-16): their home IS the PDA picking page.
// An admin previewing this role ("view as") gets a button instead, so the
// preview can't lock them out of their own home.
export default {
    name: 'PickingHome',
    computed: {
        preview() {
            return (this.$store.state.user.roles || []).includes('admin')
        }
    },
    created() {
        if (!this.preview) this.$router.replace('/pick')
    }
}
</script>
