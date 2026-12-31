import Vue from "vue";
import Router from "vue-router";

Vue.use(Router);

/* Layout */
import Layout from "@/layout";

/**
 * Note: 路由配置项
 *
 * hidden: true                     // 当设置 true 的时候该路由不会再侧边栏出现 如401，login等页面，或者如一些编辑页面/edit/1
 * alwaysShow: true                 // 当你一个路由下面的 children 声明的路由大于1个时，自动会变成嵌套的模式--如组件页面
 *                                  // 只有一个时，会将那个子路由当做根路由显示在侧边栏--如引导页面
 *                                  // 若你想不管路由下面的 children 声明的个数都显示你的根路由
 *                                  // 你可以设置 alwaysShow: true，这样它就会忽略之前定义的规则，一直显示根路由
 * redirect: noRedirect             // 当设置 noRedirect 的时候该路由在面包屑导航中不可被点击
 * name:'router-name'               // 设定路由的名字，一定要填写不然使用<keep-alive>时会出现各种问题
 * query: '{"id": 1, "name": "ry"}' // 访问路由的默认传递参数
 * roles: ['admin', 'common']       // 访问路由的角色权限
 * permissions: ['a:a:a', 'b:b:b']  // 访问路由的菜单权限
 * meta : {
    noCache: true                   // 如果设置为true，则不会被 <keep-alive> 缓存(默认 false)
    title: 'title'                  // 设置该路由在侧边栏和面包屑中展示的名字
    icon: 'svg-name'                // 设置该路由的图标，对应路径src/assets/icons/svg
    breadcrumb: false               // 如果设置为false，则不会在breadcrumb面包屑中显示
    activeMenu: '/system/user'      // 当路由设置了该属性，则会高亮相对应的侧边栏。
  }
 */

// 公共路由
export const constantRoutes = [
  {
    path: "/redirect",
    component: Layout,
    hidden: true,
    children: [
      {
        path: "/redirect/:path(.*)",
        component: () => import("@/views/redirect"),
      },
    ],
  },
  {
    path: "/login",
    component: () => import("@/views/login"),
    hidden: true,
  },
  {
    path: "/404",
    component: () => import("@/views/error/404"),
    hidden: true,
  },
  {
    // Customer stock chat (2026-11-16): the link staff send on WhatsApp. No
    // login — the token is the key; whitelisted in permission.js.
    path: "/stock/:token",
    component: () => import("@/views/stockChat/index"),
    hidden: true,
  },
  {
    // Warehouse picking on a PDA (2026-11-16): full screen, no sidebar. Needs
    // a login (not whitelisted); the page and the API check pick:order:pick.
    path: "/pick",
    component: () => import("@/views/picking/index"),
    hidden: true,
  },
  {
    path: "/401",
    component: () => import("@/views/error/401"),
    hidden: true,
  },
  {
    path: "",
    component: Layout,
    redirect: "index",
    children: [
      {
        path: "index",
        component: () => import("@/views/index"),
        name: "Index",
        meta: { title: "Home", icon: "dashboard", affix: true },
      },
    ],
  },
  {
    path: "/user",
    component: Layout,
    hidden: true,
    redirect: "noredirect",
    children: [
      {
        path: "profile",
        component: () => import("@/views/system/user/profile/index"),
        name: "Profile",
        meta: { title: "个人中心", icon: "user" },
      },
    ],
  },
  {
    // iMobile → Repair moved to iMobile Repair → Tickets (2026-10-28): old
    // links and bookmarks land on the new page (its own permission check)
    path: "/imobile/repair",
    redirect: "/imobileRepair/tickets",
    hidden: true,
  },
];

// Permission-gated module routes. These are registered in the router (so they
// are navigable) but the sidebar only shows the ones the user's permissions
// allow, and the router guard blocks direct-URL access to forbidden routes.
// `meta.permissions` lists the permission(s) that grant access to a route.
export const moduleRoutes = [
  {
    // iMobile group — top-level umbrella for iMobile-specific modules.
    // Spare Parts lived here until 2026-09, when it was promoted to its own
    // top-level "iMobile Spare Parts" menu (below) like Accessories before it.
    path: "/imobile",
    component: Layout,
    redirect: "noRedirect",
    hidden: false,
    alwaysShow: true,
    meta: { title: "iMobile", icon: "el-icon-goods" },
    children: [
      // (The Tencent-sheet Purchase Order page — this role's flattened
      // entry here and the one under iMobile Spare Parts — was retired on
      // 2026-09-23: purchasing runs in Spare Parts Purchase.)
      // (Repair moved to its own iMobile Repair menu on 2026-10-28 — below.)
      {
        // Credit Note — browse / search the imb_credit_note collection
        // built up by the Tools-page Create Credit Note submit flow.
        // Reuses the zoho:salesOrder:create permission, since admin +
        // iMobile Admin both already hold it and that's exactly who can
        // submit a credit note in the first place.
        path: "creditNote",
        component: (resolve) => require(["@/views/imobile/creditNote/index"], resolve),
        name: "ImobileCreditNote",
        meta: {
          title: "Credit Note",
          icon: "el-icon-receiving",
          permissions: ["zoho:salesOrder:create"]
        }
      },
      {
        // Screen Buyback (2026-10-13) — the ABCD grade price list: what we
        // pay back for a returned screen per model and grade, with the
        // workbook (dropdowns + lookups) downloadable. Backend
        // routes/screenBuybackRoutes; Admin, iMobile Admin, Warehouse,
        // Front Desk hold buyback:price:*.
        path: "screenBuyback",
        component: (resolve) => require(["@/views/imobile/screenBuyback/index"], resolve),
        name: "ImobileScreenBuyback",
        meta: {
          title: "Screen Buyback",
          icon: "el-icon-mobile-phone",
          permissions: ["buyback:price:view"]
        }
      },
      // (Special Order — the review page for the website form / WhatsApp
      // requests in imb_special_orders — was removed on 2026-10-07, unused.)
      // (Serials Lookup — the Apple SVP pages — moved to the iMobile Spare
      // Parts menu on 2026-10-06; their /imobile/svp/... addresses stayed.)
    ]
  },
  {
    // iMobile Repair (2026-10-28) — split out of the iMobile menu: Tickets
    // (the RepairDesk ticket list, was iMobile → Repair; the old address
    // redirects) and Shops (several RepairDesk customers grouped as one
    // customer). repair:* — Admin, iMobile Admin, iMobile Repair Admin,
    // iMobile Front Desk.
    path: "/imobileRepair",
    component: Layout,
    redirect: "noRedirect",
    hidden: false,
    alwaysShow: true,
    meta: { title: "iMobile Repair", icon: "el-icon-s-tools" },
    children: [
      {
        path: "/imobileRepair/tickets",
        component: (resolve) => require(["@/views/imobile/repair/index"], resolve),
        name: "ImobileRepair",
        meta: { title: "Tickets", icon: "el-icon-tickets", permissions: ["repair:ticket:list"] }
      },
      {
        path: "/imobileRepair/shops",
        component: (resolve) => require(["@/views/imobile/repair/shops"], resolve),
        name: "ImobileRepairShops",
        meta: { title: "Shops", icon: "el-icon-office-building", permissions: ["repair:shop:view"] }
      }
    ]
  },
  {
    // iMobile Website — content for the iMobile storefront, published through
    // embeddable widgets. First page: the banner carousel. Backend
    // routes/websiteRoutes, web:* permissions (admin + iMobile Admin).
    // Sits right below iMobile, above iMobile Spare Parts (user ask 2026-09-29).
    path: "/website",
    component: Layout,
    redirect: "noRedirect",
    alwaysShow: true,
    meta: { title: "iMobile Website", icon: "el-icon-monitor" },
    children: [
      {
        // Banners for the carousel widget: a desktop, tablet and mobile
        // image each, an optional link, drag to order.
        path: "banner",
        component: (resolve) => require(["@/views/website/banner"], resolve),
        name: "WebsiteBanner",
        meta: {
          title: "Banner",
          icon: "el-icon-picture",
          permissions: ["web:banner:view"]
        }
      },
      {
        // Email campaigns through Zoho Campaigns: drafts (mostly from the
        // agent API), preview, test send, send, then the summary report.
        path: "campaigns",
        component: (resolve) => require(["@/views/website/campaigns"], resolve),
        name: "WebsiteCampaigns",
        meta: {
          title: "Campaign",
          icon: "el-icon-message",
          permissions: ["web:campaign:view"]
        }
      },
      {
        // The popup when a shopper opens the website, during its time
        // period (user ask 2026-11-02).
        path: "notification",
        component: (resolve) => require(["@/views/website/notification"], resolve),
        name: "WebsiteNotification",
        meta: {
          title: "Notification",
          icon: "el-icon-bell",
          permissions: ["web:notification:view"]
        }
      }
    ]
  },
  {
    // iMobile Listing (user ask 2026-10-16): getting products onto the online
    // store — the store's categories, the new device models to stock parts
    // for, and the parts listing widget. Right below iMobile Website. Admin,
    // iMobile Admin, iMobile Warehouse, iMobile Purchase and Parts Supplier
    // (listing:*:*).
    path: "/listing",
    component: Layout,
    redirect: "noRedirect",
    alwaysShow: true,
    meta: { title: "iMobile Listing", icon: "el-icon-goods" },
    children: [
      {
        // Listing (was "New Products": 2026-10-06, moved here from Spare
        // Parts Purchase 2026-10-16; renamed and put first 2026-10-20 — it
        // now manages the listing and edits existing products too): the
        // device models we want parts for, whether Zoho already has each
        // part type, creating the missing items and changing existing ones.
        // The address stays /listing/new-products (links and bookmarks).
        path: "new-products",
        component: (resolve) => require(["@/views/sparePartsPurchase/newProducts"], resolve),
        name: "SppNewProducts",
        meta: {
          title: "Listing",
          icon: "el-icon-mobile-phone",
          permissions: ["listing:product:view"]
        }
      },
      {
        // New Products (2026-10-21): every product created in the dashboard
        // (Listing's Create, Purchase Order's "Create in Zoho") — review its
        // details and prices, tick it Reviewed, order it (Spare Parts
        // Purchase lines). Admin, iMobile Admin and iMobile Warehouse only.
        path: "new-items",
        component: (resolve) => require(["@/views/listing/newItems"], resolve),
        name: "ListingNewItems",
        meta: {
          title: "New Products",
          icon: "el-icon-present",
          permissions: ["newproduct:item:view"]
        }
      },
      {
        // The online store's category tree through Zoho Commerce (shared
        // with Zoho Inventory): create / edit categories, see a category's
        // products, move products into it.
        path: "categories",
        component: (resolve) => require(["@/views/website/categories"], resolve),
        name: "ListingCategories",
        meta: {
          title: "Categories",
          icon: "el-icon-menu",
          permissions: ["listing:category:view"]
        }
      },
      {
        // The qualities each classification of part comes in (2026-10-16):
        // the create dialogs offer only the item's classification's ones.
        path: "qualities",
        component: (resolve) => require(["@/views/website/qualities"], resolve),
        name: "ListingQualities",
        meta: {
          title: "Qualities",
          icon: "el-icon-medal",
          permissions: ["listing:quality:view"]
        }
      },
      {
        // Spare parts with no product image in Zoho, from the register's
        // imageId (null = no image); per-row upload to Zoho. Moved here from
        // Spare Parts Purchase (2026-10-16); still gated spp:image:view /
        // zoho:stock:view — the same accounts as listing:*:*.
        path: "missing-images",
        component: (resolve) => require(["@/views/zohoInventory/missingImages"], resolve),
        name: "MissingImages",
        meta: {
          title: "Missing Images",
          icon: "el-icon-picture-outline",
          permissions: ["spp:image:view", "zoho:stock:view"]
        }
      },
      {
        // The spare parts browser widget (moved here from iMobile Website
        // 2026-10-16): what it holds, its embed code and a preview. The
        // data is the stock register — nothing to manage.
        path: "widget",
        component: (resolve) => require(["@/views/website/spareParts"], resolve),
        name: "WebsiteSpareParts",
        meta: {
          title: "Listing Widget",
          icon: "el-icon-data-board",
          permissions: ["listing:widget:view"]
        }
      }
    ]
  },
  {
    // iMobile Accountant (2026-09-30) — what customers owe iMobile, read
    // from Zoho Inventory. Only admin and the iMobile Accountant role hold
    // acct:* (backend routes/accountantRoutes).
    path: "/accountant",
    component: Layout,
    redirect: "noRedirect",
    alwaysShow: true,
    meta: { title: "iMobile Accountant", icon: "el-icon-coin" },
    children: [
      {
        // Rebuilt 2026-10-01 around consignment invoicing: sold devices not
        // invoiced yet (raise invoices per shop, in one go) and the unpaid
        // consignment invoices. (The earlier unpaid-Zoho-invoice Dashboard
        // was taken out the same day.)
        path: "dashboard",
        component: (resolve) => require(["@/views/accountant/dashboard"], resolve),
        name: "AccountantDashboard",
        meta: {
          title: "Dashboard",
          icon: "el-icon-data-analysis",
          permissions: ["acct:consign:invoice"]
        }
      },
      {
        // The My Fone shops: what the group and each shop owes; a shop
        // opens its statement in a drawer on the same page.
        path: "myfone",
        component: (resolve) => require(["@/views/accountant/myfone"], resolve),
        name: "AccountantMyFone",
        meta: {
          title: "My Fone",
          icon: "el-icon-s-shop",
          permissions: ["acct:myfone:view"]
        }
      }
    ]
  },
  {
    // iMobile Spare Parts — the former iMobile → Spare Parts submenu,
    // promoted out of the iMobile group to its own top-level menu (2026-09),
    // sitting after iMobile Website and before Spare Parts Purchase.
    //
    // Page paths stay `/zohoInventory/...` and `/imobile/...` so existing
    // deep links and the home-page quick-action links (which reference
    // `/zohoInventory/stockMonitoring` etc.) keep working — only the
    // sidebar / routing layer moved.
    path: "/imobileSpareParts",
    component: Layout,
    redirect: "noRedirect",
    hidden: false,
    alwaysShow: true,
    meta: { title: "iMobile Spare Parts", icon: "el-icon-notebook-2" },
    children: [
      {
        // Browse Items (user ask 2026-10-07; first in the menu since the same
        // day, Stock Monitoring is collections only): every part by Device Brand →
        // Series → Model, with type chips, stock, sales, the four price
        // lists and the On order cell. Admin and iMobile Warehouse only
        // (parts:browse:view — Admin through *:*:*).
        path: "/zohoInventory/browseItems",
        component: (resolve) => require(["@/views/zohoInventory/browseItems"], resolve),
        name: "BrowseItems",
        meta: {
          title: "Browse Items",
          icon: "el-icon-s-grid",
          permissions: ["parts:browse:view"]
        }
      },
      {
        path: "/zohoInventory/stockMonitoring",
        component: (resolve) => require(["@/views/zohoInventory/stockmonitoring"], resolve),
        name: "StockMonitoring",
        meta: {
          title: "Stock Monitoring",
          // Chart/line icon reads as "monitoring" at a glance — better
          // than the previous `goods` value which had no matching SVG
          // sprite and rendered blank.
          icon: "el-icon-data-line",
          permissions: ["zoho:stock:view"]
        }
      },
      {
        // The snapshot dashboard now lives INSIDE Stock Monitoring (the
        // Dashboard tab above the category tree, and the page's landing
        // view) — this hidden redirect keeps old deep links working.
        // It must carry the target's permission: a permission-less child
        // survives the route filter for EVERY user, which kept this whole
        // group on the sidebar (empty) for roles with no access to it.
        path: "/zohoInventory/stockDashboard",
        redirect: "/zohoInventory/stockMonitoring",
        hidden: true,
        meta: { permissions: ["zoho:stock:view"] }
      },
      {
        // All spare-parts SKUs with the four price-list rates from the
        // daily snapshot, plus price-health tiles (missing / placeholder /
        // below cost / wrong order).
        path: "/zohoInventory/priceMonitoring",
        component: (resolve) => require(["@/views/zohoInventory/priceMonitoring"], resolve),
        name: "PriceMonitoring",
        meta: {
          title: "Price Monitoring",
          icon: "el-icon-money",
          permissions: ["zoho:stock:view"]
        }
      },
      {
        // Missing Images moved to Spare Parts Purchase (2026-09-28), then to
        // iMobile Listing (2026-10-16); the old address still lands there.
        // Staff only: any permitted child — even a hidden one — keeps this
        // group on the sidebar, and the parts supplier never had this address.
        path: "/zohoInventory/missingImages",
        redirect: "/listing/missing-images",
        hidden: true,
        meta: { permissions: ["zoho:stock:view"] }
      },
      {
        // Retired from the sidebar (2026-09) — collections are managed on
        // the Stock Monitoring tree now (⋯ menus + the Manage Category
        // gear). The route stays navigable for old links/bookmarks.
        path: "/zohoInventory/collections",
        component: (resolve) => require(["@/views/products/collection"], resolve),
        name: "Collections",
        hidden: true,
        meta: {
          title: "Collections",
          permissions: ["zoho:collection:view"]
        }
      },
      {
        // Catalogue — the IMB parts catalogue (imb_products + its
        // brand/category/model/quality reference data). Nested submenu
        // via ParentView (a transparent <router-view /> wrapper used by
        // RuoYi/vue-element-admin to render nested submenu groups without
        // adding a real page in the middle). Reuses the collection
        // permissions since the same iMobile Admin role manages this
        // product data. Page paths stay absolute (/imobile/catalogue/...)
        // so existing links keep working.
        path: "catalogue",
        component: (resolve) => require(["@/components/ParentView"], resolve),
        redirect: "noRedirect",
        alwaysShow: true,
        meta: { title: "Catalogue", icon: "el-icon-collection" },
        children: [
          {
            path: "/imobile/catalogue/products",
            component: (resolve) => require(["@/views/imobile/catalogue/products"], resolve),
            name: "CatalogueProducts",
            meta: {
              title: "Products",
              icon: "el-icon-goods",
              permissions: ["zoho:collection:view"]
            }
          },
          {
            path: "/imobile/catalogue/reference",
            component: (resolve) => require(["@/views/imobile/catalogue/reference"], resolve),
            name: "CatalogueReference",
            meta: {
              title: "Reference Data",
              icon: "el-icon-s-operation",
              permissions: ["zoho:collection:view"]
            }
          }
        ]
      },
      {
        // Serials Lookup — the Apple SVP feature: the genuine-serial list
        // (uploaded from the supplier's sheet) the public lookup site checks
        // against, plus the customer enquiries it generates. Grouped as a
        // submenu via ParentView, like Catalogue. Moved here from the
        // iMobile menu (user ask 2026-10-06); the page paths stay
        // /imobile/svp/... so the notification link and bookmarks still work.
        path: "svp",
        component: (resolve) => require(["@/components/ParentView"], resolve),
        redirect: "noRedirect",
        alwaysShow: true,
        meta: { title: "Serials Lookup", icon: "el-icon-search" },
        children: [
          {
            path: "/imobile/svp/serials",
            component: (resolve) => require(["@/views/imobile/svp/serials"], resolve),
            name: "ImobileSvpSerials",
            meta: {
              title: "Serials",
              icon: "el-icon-files",
              permissions: ["svp:serial:view"]
            }
          },
          {
            path: "/imobile/svp/enquiries",
            component: (resolve) => require(["@/views/imobile/svp/enquiries"], resolve),
            name: "ImobileSvpEnquiry",
            meta: {
              title: "Enquiries",
              icon: "el-icon-chat-dot-round",
              permissions: ["svp:enquiry:view"]
            }
          }
        ]
      }
    ]
  },
  {
    // Picking (2026-11-16): the picks submitted from the PDA page (/pick).
    path: "/picking",
    component: Layout,
    redirect: "noRedirect",
    hidden: false,
    alwaysShow: true,
    meta: { title: "Picking", icon: "el-icon-s-order" },
    children: [
      {
        path: "records",
        component: (resolve) => require(["@/views/picking/records"], resolve),
        name: "PickRecords",
        meta: {
          title: "Pick Records",
          icon: "el-icon-document-checked",
          permissions: ["pick:record:view"]
        }
      }
    ]
  },
  {
    // Spare Parts Purchase — the in-app purchase process (2026-09): what
    // iMobile asks for, what the purchase partner buys and ships, what
    // arrives. Replaces the sheet-backed iMobile → Purchase Order page once
    // its open orders are imported. Shared by admin, iMobile Admin and the
    // Parts Supplier role (spp:* permissions).
    path: "/sparePartsPurchase",
    component: Layout,
    redirect: "noRedirect",
    hidden: false,
    alwaysShow: true,
    meta: { title: "Spare Parts Purchase", icon: "el-icon-shopping-cart-2" },
    children: [
      {
        path: "orders",
        component: (resolve) => require(["@/views/sparePartsPurchase/orders"], resolve),
        name: "SppOrders",
        meta: {
          title: "Purchase Order",
          icon: "el-icon-notebook-2",
          permissions: ["spp:order:view"]
        }
      },
      {
        // 下单批次: pending lines placed with one supplier, the list sent to
        // them, and their quoted prices keyed back in.
        path: "order-batches",
        component: (resolve) => require(["@/views/sparePartsPurchase/orderBatches"], resolve),
        name: "SppOrderBatches",
        meta: {
          title: "Order Batches",
          icon: "el-icon-document-checked",
          permissions: ["spp:order:supply"]
        }
      },
      {
        path: "batches",
        component: (resolve) => require(["@/views/sparePartsPurchase/batches"], resolve),
        name: "SppBatches",
        meta: {
          title: "Dispatch Batches",
          icon: "el-icon-truck",
          permissions: ["spp:batch:view"]
        }
      },
      {
        // Missing Images moved on to iMobile Listing (2026-10-16); the old
        // address still lands there.
        path: "missing-images",
        redirect: "/listing/missing-images",
        hidden: true,
        meta: { permissions: ["spp:image:view", "zoho:stock:view"] }
      }
    ]
  },
  {
    // iMobile Accessories — promoted out of the iMobile group to its own
    // top-level menu (2026-09). Same Stock Monitoring / Collections
    // functionality as Spare Parts but over its own collection set
    // (meta.scope switches the data source in the shared pages/API).
    // Deliberately no Tencent purchase-order integration and no Create PO.
    // Page paths keep /imobile/accessories/... so existing deep links
    // keep working.
    path: "/imobileAccessories",
    component: Layout,
    redirect: "noRedirect",
    hidden: false,
    alwaysShow: true,
    meta: { title: "iMobile Accessories", icon: "el-icon-headset" },
    children: [
      {
        path: "/imobile/accessories/stockMonitoring",
        component: (resolve) => require(["@/views/accessories/stockmonitoring"], resolve),
        name: "AccessoryStockMonitoring",
        meta: {
          title: "Stock Monitoring",
          icon: "el-icon-data-line",
          permissions: ["zoho:stock:view"],
          // iMobile Warehouse holds the stock permissions for Spare Parts only.
          excludeRoles: ["imobile-warehouse"],
          scope: "accessories"
        }
      },
      {
        path: "/imobile/accessories/collections",
        component: (resolve) => require(["@/views/accessories/collection"], resolve),
        name: "AccessoryCollections",
        meta: {
          title: "Collections",
          icon: "el-icon-files",
          permissions: ["zoho:collection:view"],
          excludeRoles: ["imobile-warehouse"],
          scope: "accessories"
        }
      }
    ]
  },
  {
    // Exyon Accessories (2026-10-08) — Exyon's accessory orders, read from
    // their MySQL table exyon.accessory_orders: Orders, Dispatch, Pick Lists.
    // Admin, the Exyon roles and iMobile Warehouse (exyon:accessory:*, 2026-10-21).
    path: "/exyonAccessories",
    component: Layout,
    redirect: "noRedirect",
    hidden: false,
    alwaysShow: true,
    meta: { title: "Exyon Accessories", icon: "el-icon-goods" },
    children: [
      {
        path: "/exyonAccessories/orders",
        component: (resolve) => require(["@/views/exyonAccessories/orders"], resolve),
        name: "ExyonAccessoryOrders",
        meta: { title: "Orders", icon: "el-icon-tickets", permissions: ["exyon:accessory:view"] }
      },
      {
        // the Pick / New orders to process (2026-10-08): single line items
        // (by SKU), multiple line items, and the ones on a pick list
        path: "/exyonAccessories/dispatch",
        component: (resolve) => require(["@/views/exyonAccessories/dispatch"], resolve),
        name: "ExyonAccessoryDispatch",
        meta: { title: "Dispatch", icon: "el-icon-box", permissions: ["exyon:accessory:view"] }
      },
      {
        // one record per day of the orders being processed, printed as a
        // pick list (2026-10-08)
        path: "/exyonAccessories/pickLists",
        component: (resolve) => require(["@/views/exyonAccessories/pickLists"], resolve),
        name: "ExyonAccessoryPickLists",
        meta: { title: "Pick Lists", icon: "el-icon-printer", permissions: ["exyon:accessory:view"] }
      }
    ]
  },
  {
    // Defective Devices (2026-10-09) — old or faulty units sold as they are,
    // one listing per unit with AI-drafted text, photos and video. Admin-only
    // for now (only admin's wildcard carries defect:*).
    path: "/defective",
    component: Layout,
    redirect: "noRedirect",
    hidden: false,
    alwaysShow: true,
    meta: { title: "Defective Devices", icon: "el-icon-mobile-phone" },
    children: [
      {
        // a listing built in a chat with the AI assistant (2026-10-09)
        path: "/defective/new",
        component: (resolve) => require(["@/views/defective/newListing"], resolve),
        name: "DefectiveNewListing",
        meta: { title: "New Listing", icon: "el-icon-chat-line-round", permissions: ["defect:listing:manage"], hideAiOrb: true }
      },
      {
        path: "/defective/listings",
        component: (resolve) => require(["@/views/defective/listings"], resolve),
        name: "DefectiveListings",
        meta: { title: "Listings", icon: "el-icon-collection", permissions: ["defect:listing:view"], hideAiOrb: true }
      }
    ]
  },
  {
    path: "/sqt",
    component: Layout,
    redirect: "noRedirect",
    hidden: false,
    alwaysShow: true,
    meta: { title: "SQT", icon: "el-icon-s-cooperation" },
    children: [
      {
        path: "cases",
        component: (resolve) => require(["@/views/sqt/cases/index"], resolve),
        name: "SqtCases",
        meta: {
          title: "Cases",
          icon: "el-icon-tickets",
          permissions: ["sqt:case:list"]
        }
      },
      {
        // Need Attention (2026-10-28): SquareTrade follow-up emails the
        // user's automation picks up from the mailbox — read them (from the
        // mailbox) and reply from here. sqt:email:* = the sqt:*:* roles
        // (Admin, TechElite Admin, iMobile Front Desk, Exyon Admin).
        // Backend routes/sqtRoutes/caseEmails.
        path: "attention",
        component: (resolve) => require(["@/views/sqt/attention/index"], resolve),
        name: "SqtAttention",
        meta: {
          title: "Need Attention",
          icon: "el-icon-message",
          permissions: ["sqt:email:view"]
        }
      },
      {
        // Call Center (2026-10-13): the cases still to phone, the customer's
        // details, mark as contacted, notes. The SQT Call Center role holds
        // only sqt:callcenter:*, so this is its whole menu; Admin / TechElite
        // Admin / Front Desk see it too. Backend routes/sqtRoutes/callCenter.
        path: "callCenter",
        component: (resolve) => require(["@/views/sqt/callCenter/index"], resolve),
        name: "SqtCallCenter",
        meta: {
          title: "Call Center",
          icon: "el-icon-phone-outline",
          permissions: ["sqt:callcenter:view"]
        }
      },
      {
        // Return tracking dashboard — outstanding parts/devices to recover
        // from shops on terminal cases. HQ-only (sqt:case:trackReturn), so the
        // menu link is hidden from shop roles.
        path: "returns",
        component: (resolve) => require(["@/views/sqt/returns/index"], resolve),
        name: "SqtReturns",
        meta: {
          title: "Returns",
          icon: "el-icon-refresh-left",
          permissions: ["sqt:case:trackReturn"]
        }
      },
      {
        path: "shops",
        component: (resolve) => require(["@/views/sqt/shops/index"], resolve),
        name: "SqtShops",
        meta: {
          title: "Shops",
          icon: "el-icon-office-building",
          permissions: ["sqt:shop:list"]
        }
      },
      {
        path: "models",
        component: (resolve) => require(["@/views/sqt/models/index"], resolve),
        name: "SqtModels",
        meta: {
          title: "Models",
          // CPU icon reads as "device spec sheet" and keeps Models visually
          // distinct from the iMobile parent (which uses mobile-phone).
          icon: "el-icon-cpu",
          permissions: ["sqt:model:list"]
        }
      },
      {
        path: "models/:id",
        component: (resolve) => require(["@/views/sqt/models/detail"], resolve),
        name: "SqtModelDetail",
        hidden: true,
        meta: {
          title: "Model Detail",
          activeMenu: "/sqt/models",
          permissions: ["sqt:model:list"]
        }
      }
    ]
  },
  {
    // InFlow — sales orders + customers, ingested via the public webhook
    // (/integration/inflow). Admin + iMobile Admin view; recording payments is
    // Admin-only (inflow:order:payment).
    path: "/inflow",
    component: Layout,
    redirect: "/inflow/salesOrders",
    alwaysShow: true,
    meta: { title: "InFlow", icon: "el-icon-money" },
    children: [
      {
        path: "salesOrders",
        component: (resolve) => require(["@/views/inflow/salesOrders"], resolve),
        name: "InflowSalesOrders",
        meta: {
          title: "Sales Orders",
          icon: "el-icon-s-order",
          permissions: ["inflow:order:view"]
        }
      },
      {
        // Credit notes as their own module (2026-12-30): the list, the
        // detail, and making one — with a warning on an item the customer
        // never ordered. Making / deleting needs inflow:order:payment.
        path: "creditNotes",
        component: (resolve) => require(["@/views/inflow/creditNotes"], resolve),
        name: "InflowCreditNotes",
        meta: {
          title: "Credit Notes",
          icon: "el-icon-tickets",
          permissions: ["inflow:order:view"]
        }
      },
      {
        path: "orderDispatch",
        component: (resolve) => require(["@/views/inflow/orderDispatch"], resolve),
        name: "InflowOrderDispatch",
        meta: {
          title: "Order Dispatch",
          icon: "el-icon-box",
          permissions: ["inflow:order:view"]
        }
      },
      {
        path: "owingStocks",
        // off the side menu (user 2026-12-31) — the page still opens by its address
        hidden: true,
        component: (resolve) => require(["@/views/inflow/owingStocks"], resolve),
        name: "InflowOwingStocks",
        meta: {
          title: "Owing Stocks",
          icon: "el-icon-warning-outline",
          permissions: ["inflow:order:view"]
        }
      },
      {
        path: "skuMapping",
        // off the side menu (user 2026-12-31) — the page still opens by its address
        hidden: true,
        component: (resolve) => require(["@/views/inflow/skuMapping"], resolve),
        name: "InflowSkuMapping",
        meta: {
          title: "SKU Mapping",
          icon: "el-icon-collection-tag",
          permissions: ["inflow:order:view"]
        }
      },
      {
        path: "customers",
        component: (resolve) => require(["@/views/inflow/customers"], resolve),
        name: "InflowCustomers",
        meta: {
          title: "Customer",
          icon: "el-icon-user",
          permissions: ["inflow:customer:view"]
        }
      },
      {
        // Each vendor's details for the invoices drawn in the dashboard
        // (address, contacts, bank details) + new vendors for New Order
        // (2026-12-29).
        path: "vendors",
        component: (resolve) => require(["@/views/inflow/vendors"], resolve),
        name: "InflowVendors",
        meta: {
          title: "Company",
          icon: "el-icon-office-building",
          permissions: ["inflow:order:view"]
        }
      }
    ]
  },
  {
    // Statement — reached via a button, not the sidebar (hidden), because the
    // admin role is a super-user that would otherwise see every gated route.
    // Dual-mode: a portal login opens their OWN statement (no query); an admin
    // opens a customer's via ?customer=<name> from the Customer page.
    path: "/statement",
    component: Layout,
    hidden: true,
    redirect: "/statement/index",
    children: [
      {
        path: "index",
        component: (resolve) => require(["@/views/inflow/statement"], resolve),
        name: "InflowStatement",
        meta: {
          title: "Statement",
          icon: "el-icon-document",
          activeMenu: "/inflow/customers",
          permissions: ["inflow:statement:view"]
        }
      }
    ]
  },
  {
    // InFlow customer portal — Dispatch Status: read-only view of the
    // dispatch records linked to the logged-in customer (uploaded lists +
    // their mapped sales orders).
    path: "/portal/dispatch",
    component: Layout,
    meta: { exclusiveRoles: ["inflow-customer"] },
    children: [
      {
        path: "index",
        component: (resolve) => require(["@/views/inflow/portalDispatch"], resolve),
        name: "InflowPortalDispatch",
        meta: { title: "Dispatch Status", icon: "el-icon-box" }
      }
    ]
  },
  {
    // InFlow customer portal — Order History. `exclusiveRoles` gates it to
    // inflow-customer WITHOUT the admin super-user bypass, so it shows on the
    // customer's sidebar but never the admin's (where it would render empty).
    path: "/portal/orders",
    component: Layout,
    meta: { exclusiveRoles: ["inflow-customer"] },
    children: [
      {
        path: "index",
        component: (resolve) => require(["@/views/inflow/orderHistory"], resolve),
        name: "InflowOrderHistory",
        meta: { title: "Order History", icon: "el-icon-tickets" }
      }
    ]
  },
  {
    // Devices Customer portal — My Devices: refurbished devices sold to the
    // Refurbished customer linked on the login (System → Users). Its own
    // role since 2026-11-09 (user: "separate the devices customer into an
    // individual role"), combinable with InFlow Customer. The page shows a
    // friendly empty state when the account isn't linked.
    path: "/portal/devices",
    component: Layout,
    meta: { exclusiveRoles: ["devices-customer"] },
    children: [
      {
        path: "index",
        component: (resolve) => require(["@/views/inflow/myDevices"], resolve),
        name: "InflowMyDevices",
        meta: { title: "My Devices", icon: "el-icon-mobile-phone" }
      }
    ]
  },
  {
    // iMobile Repair shop portal (2026-11-13) — Repair Tickets: the RepairDesk
    // tickets of the shop group linked on the login (System → Users), and New
    // ticket. Shop logins only (no admin bypass); the backend scopes it all.
    path: "/portal/repair",
    component: Layout,
    meta: { exclusiveRoles: ["repair-customer"] },
    children: [
      {
        path: "index",
        component: (resolve) => require(["@/views/repairPortal/index"], resolve),
        name: "RepairPortalTickets",
        meta: { title: "Repair Tickets", icon: "el-icon-s-tools" }
      }
    ]
  },
  {
    // InFlow customer portal — Statement (the same statement.vue an admin opens
    // via ?customer=; here with no query, so it loads the caller's OWN account).
    path: "/portal/statement",
    component: Layout,
    meta: { exclusiveRoles: ["inflow-customer"] },
    children: [
      {
        path: "index",
        component: (resolve) => require(["@/views/inflow/statement"], resolve),
        name: "InflowPortalStatement",
        meta: { title: "Statement", icon: "el-icon-document" }
      }
    ]
  },
  {
    // Refurbished Device — rebuilt around the Stock page (the old Scraper /
    // AI pages now live under ExEngine and System). refurb:stock:view =
    // admin + iMobile Admin (refurb:*:*); grant it to widen.
    path: "/refurbishedPhones",
    component: Layout,
    redirect: "noRedirect",
    alwaysShow: true,
    meta: { title: "Refurbished Device", icon: "el-icon-mobile-phone" },
    // Three sub menus. Leaf paths stay absolute (/refurbished/... and
    // /consignment/...) so existing deep links and bookmarks keep working —
    // only the sidebar nesting changes.
    children: [
      {
        // Pending Stock 待入库 (2026-10-20, first named Pre-Check): a phone
        // supplier's devices listed before they are checked in Blackbelt
        // and loaded into Stock — its own records (IMEI, device, supplier,
        // assign, note), scoped to their source; "Add to Stock" moves one
        // in. Above Stock (user). Phone suppliers only: exclusiveRoles keeps
        // it off every staff sidebar, admin's too.
        path: "/refurbished/pending-stock",
        component: (resolve) => require(["@/views/refurbished/precheck"], resolve),
        name: "RefurbishedPrecheck",
        meta: {
          title: "Pending Stock",
          icon: "el-icon-document-checked",
          exclusiveRoles: ["phone-supplier"]
        }
      },
      {
        // The register itself sits at the top level — it is the anchor
        // every sub menu below works against.
        path: "/refurbished/stock",
        component: (resolve) => require(["@/views/refurbished/stock"], resolve),
        name: "RefurbishedStock",
        meta: {
          title: "Stock",
          icon: "el-icon-box",
          permissions: ["refurb:stock:view"]
        }
      },
      {
        // The selling price list (the Stock Chat's) against the stock:
        // missing prices to fill in + the list itself (2026-12-21). First
        // under Sales; right below Stock since 2026-12-29 (user).
        path: "/refurbished/pricing",
        component: (resolve) => require(["@/views/refurbished/pricing"], resolve),
        name: "RefurbishedPricing",
        meta: {
          title: "Pricing",
          icon: "el-icon-price-tag",
          permissions: ["refurb:price:view"]
        }
      },
      {
        // A phone supplier's own upstream suppliers — where their stock
        // comes from. Data is scoped server-side to their stock source;
        // exclusiveRoles keeps the page off every staff sidebar. Right
        // after Stock, before Supply Batches (user 2026-11-04).
        path: "/refurbished/suppliers",
        component: (resolve) => require(["@/views/refurbished/suppliers"], resolve),
        name: "RefurbishedSuppliers",
        meta: {
          title: "Suppliers",
          icon: "el-icon-office-building",
          exclusiveRoles: ["phone-supplier"]
        }
      },
      {
        // The selling side: everything that moves stock to and from
        // customers.
        path: "sales",
        component: (resolve) => require(["@/components/ParentView"], resolve),
        redirect: "noRedirect",
        alwaysShow: true,
        meta: { title: "Sales", icon: "el-icon-sell" },
        children: [
          {
            // Selling stock: RSO-numbered orders that mark devices Sold.
            path: "/refurbished/sales-orders",
            component: (resolve) => require(["@/views/refurbished/salesOrders"], resolve),
            name: "RefurbishedSalesOrders",
            meta: {
              title: "Sales Orders",
              icon: "el-icon-sell",
              permissions: ["refurb:sale:view"]
            }
          },
          {
            // Orders from the WhatsApp chat bot (CO-), apart from Sales
            // Orders: by model / storage / grade + qty (2026-11-25).
            path: "/refurbished/chat-orders",
            component: (resolve) => require(["@/views/refurbished/chatOrders"], resolve),
            name: "RefurbishedChatOrders",
            meta: {
              title: "Chat Orders",
              icon: "el-icon-chat-line-square",
              permissions: ["refurb:sale:view"]
            }
          },
          {
            // Devices coming back from a customer — picked from what that
            // customer currently holds, and back into stock on create.
            path: "/refurbished/sales-returns",
            component: (resolve) => require(["@/views/refurbished/salesReturns"], resolve),
            name: "RefurbishedSalesReturns",
            meta: {
              title: "Sales Return",
              icon: "el-icon-refresh-left",
              permissions: ["refurb:sale:view"]
            }
          },
          {
            // Buyer registry referenced by sales orders.
            path: "/refurbished/customers",
            component: (resolve) => require(["@/views/refurbished/customers"], resolve),
            name: "RefurbishedCustomers",
            meta: {
              title: "Customers",
              icon: "el-icon-user",
              permissions: ["refurb:sale:view"]
            }
          },
          {
            // Customer stock chat: the enable list (by phone), its price
            // list and what customers see (2026-11-16).
            path: "/refurbished/stock-chat",
            component: (resolve) => require(["@/views/refurbished/stockChat"], resolve),
            name: "RefurbishedStockChat",
            meta: {
              title: "Stock Chat",
              icon: "el-icon-chat-dot-round",
              permissions: ["refurb:stockchat:manage"]
            }
          }
        ]
      },
      {
        // Consignment — devices placed with partner shops, moved in from
        // its old top-level spot. Insights + Shops are admin-side; Devices
        // is shared with the consignment-shop logins (whose data is scoped
        // server-side to their own shop).
        path: "consignment",
        component: (resolve) => require(["@/components/ParentView"], resolve),
        redirect: "noRedirect",
        alwaysShow: true,
        meta: { title: "Consignment", icon: "el-icon-box" },
        children: [
          {
            path: "/consignment/insights",
            component: (resolve) => require(["@/views/consignment/insights"], resolve),
            name: "ConsignmentInsights",
            meta: { title: "Insights", icon: "el-icon-data-analysis", permissions: ["consign:insight:view"] }
          },
          {
            path: "/consignment/devices",
            component: (resolve) => require(["@/views/consignment/devices"], resolve),
            name: "ConsignmentDevices",
            meta: { title: "Devices", icon: "el-icon-mobile-phone", permissions: ["consign:device:view"] }
          },
          {
            // Invoices to the shops for what they sold: how many sold
            // devices aren't on an invoice yet, raise one per shop when it
            // suits (2026-10-01 — AirTable used to; those imported).
            path: "/consignment/invoices",
            component: (resolve) => require(["@/views/consignment/invoices"], resolve),
            name: "ConsignmentInvoices",
            meta: { title: "Invoices", icon: "el-icon-tickets", permissions: ["consign:invoice:manage"] }
          },
          {
            path: "/consignment/shops",
            component: (resolve) => require(["@/views/consignment/shops"], resolve),
            name: "ConsignmentShops",
            meta: { title: "Shops", icon: "el-icon-s-shop", permissions: ["consign:shop:manage"] }
          }
        ]
      },
      {
        // The inbound and upkeep side: shipments arriving and units away
        // being fixed.
        path: "warehouse",
        component: (resolve) => require(["@/components/ParentView"], resolve),
        redirect: "noRedirect",
        alwaysShow: true,
        meta: { title: "Warehouse", icon: "el-icon-truck" },
        children: [
          {
            // Supplier shipments counted in by the warehouse, then pushed
            // into Stock under the iMobile location. exclusiveRoles =
            // strict match: Admin, iMobile Admin (2026-09-21) and iMobile
            // Warehouse (2026-10-09), nobody else.
            path: "/refurbished/incoming",
            component: (resolve) => require(["@/views/refurbished/incoming"], resolve),
            name: "RefurbishedIncoming",
            meta: {
              title: "Incoming Stocks",
              icon: "el-icon-download",
              exclusiveRoles: ["admin", "imobile-admin", "imobile-warehouse"]
            }
          },
          {
            // Supplier shipments to iMobile — suppliers create them, staff
            // can watch them here too; the warehouse receives the
            // auto-created record through Incoming Stocks. A phone supplier
            // has nothing else under Warehouse, so their sidebar shows it
            // one level up, beside Stock (liftForPhoneSupplier, 2026-10-20).
            path: "/refurbished/supply",
            component: (resolve) => require(["@/views/refurbished/supplyBatches"], resolve),
            name: "RefurbishedSupplyBatches",
            meta: {
              title: "Supply Batches",
              icon: "el-icon-truck",
              permissions: ["refurb:supply:view"],
              liftForPhoneSupplier: true
            }
          },
          {
            // The records left by bulk shelf moves (Assign To Exyon on the
            // Stock page) — printable transfer notes and spreadsheets (2026-10-09).
            // Not for phone suppliers (2026-10-20) — the API refuses them too.
            path: "/refurbished/transfers",
            component: (resolve) => require(["@/views/refurbished/transfers"], resolve),
            name: "RefurbishedTransfers",
            meta: {
              title: "Transfers",
              icon: "el-icon-sort",
              permissions: ["refurb:stock:view"],
              excludeRoles: ["phone-supplier"]
            }
          },
          {
            // Faulty devices sent to a workshop and reconciled back in.
            // The list may include units we do not hold in the register.
            path: "/refurbished/repairs",
            component: (resolve) => require(["@/views/refurbished/repairs"], resolve),
            name: "RefurbishedRepairs",
            meta: {
              title: "For Repair",
              icon: "el-icon-set-up",
              permissions: ["refurb:repair:view"]
            }
          },
          {
            // The small managed list of workshops.
            path: "/refurbished/repairers",
            component: (resolve) => require(["@/views/refurbished/repairers"], resolve),
            name: "RefurbishedRepairers",
            meta: {
              title: "Repairers",
              icon: "el-icon-s-custom",
              permissions: ["refurb:repair:view"]
            }
          }
        ]
      },
      // The next two are phone-supplier pages placed AFTER the Warehouse
      // group on purpose: a phone supplier's Supply Batches is lifted into
      // the Warehouse group's spot, and the user's order (2026-11-04) is
      // 待入库, 库存, 供应商, 供货批次, 维修商, 维修批次. Staff never see either page.
      {
        // The phone supplier's own repairers, for those batches (2026-11-04).
        // Not the staff Repairers page under Warehouse (workshops iMobile uses).
        path: "/refurbished/my-repairers",
        component: (resolve) => require(["@/views/refurbished/precheckRepairers"], resolve),
        name: "RefurbishedPrecheckRepairers",
        meta: {
          title: "Repairers",
          icon: "el-icon-s-custom",
          exclusiveRoles: ["phone-supplier"]
        }
      },
      {
        // Pending Stock devices sent to the phone supplier's repairers in
        // batches (2026-11-04): assigned devices go 已分配, marked 已处理 one
        // by one or the whole batch. Phone suppliers only, like Pending Stock.
        path: "/refurbished/repair-batches",
        component: (resolve) => require(["@/views/refurbished/repairBatches"], resolve),
        name: "RefurbishedPrecheckRepairBatches",
        meta: {
          title: "Repair Batches",
          icon: "el-icon-set-up",
          exclusiveRoles: ["phone-supplier"]
        }
      },
    ]
  },
  {
    // Blackbelt — admin-only for now (only admin's wildcard carries
    // blackbelt:*). Page contents to be defined; placeholders meanwhile.
    path: "/blackbelt",
    component: Layout,
    redirect: "noRedirect",
    hidden: false,
    alwaysShow: true,
    meta: { title: "Blackbelt", icon: "el-icon-medal" },
    children: [
      {
        path: "accounts",
        component: (resolve) => require(["@/views/blackbelt/accounts"], resolve),
        name: "BlackbeltAccounts",
        meta: { title: "Accounts", icon: "el-icon-office-building", permissions: ["blackbelt:account:view"] }
      },
      {
        path: "invoices",
        component: (resolve) => require(["@/views/blackbelt/invoices"], resolve),
        name: "BlackbeltInvoices",
        meta: { title: "Invoices", icon: "el-icon-tickets", permissions: ["blackbelt:invoice:view"] }
      }
    ]
  },
  {
    // Embed Ordering — distributors embed our parts widget on their own
    // site and sell to their customers; orders land in their portal and,
    // once confirmed, become Zoho sales orders. Self-contained module:
    // backend routes/embedOrderingRoutes, embed_ordering_* collections, embedOrdering:* permissions.
    path: "/embed-ordering",
    component: Layout,
    redirect: "noRedirect",
    alwaysShow: true,
    meta: { title: "Embed Ordering", icon: "el-icon-shopping-cart-full" },
    children: [
      {
        // Orders placed through the ordering widget (user, 2026-11-06 —
        // demo: no prices, stays in the dashboard; iMobile staff, Admin only).
        path: "orders",
        component: (resolve) => require(["@/views/embedOrdering/orders"], resolve),
        name: "EmbedOrders",
        meta: {
          title: "Orders",
          icon: "el-icon-tickets",
          permissions: ["embedOrdering:order:view"]
        }
      },
      {
        // The embeddable ordering widget (a copy of iMobile Listing →
        // Listing Widget with a cart): embed code per distributor + preview.
        path: "widget",
        component: (resolve) => require(["@/views/embedOrdering/orderingWidget"], resolve),
        name: "EmbedOrderingWidget",
        meta: {
          title: "Ordering Widget",
          icon: "el-icon-data-board",
          permissions: ["embedOrdering:distributor:view"]
        }
      },
      {
        // 3D exploded models (.glb) per phone model (user, 2026-11-06 — "only
        // 3D diagram" for the ordering widget): upload, link each part to
        // our items, publish → the widget's "3D view".
        path: "diagrams-3d",
        component: (resolve) => require(["@/views/embedOrdering/diagrams3d"], resolve),
        name: "EmbedDiagrams3d",
        meta: {
          title: "3D Diagrams",
          icon: "el-icon-box",
          permissions: ["embedOrdering:diagram:view"]
        }
      },
      {
        // Businesses embedding the widget — contact details, the sites
        // allowed to load it, their public key and Zoho contact.
        path: "distributors",
        component: (resolve) => require(["@/views/embedOrdering/distributors"], resolve),
        name: "EmbedDistributors",
        meta: {
          title: "Distributors",
          icon: "el-icon-office-building",
          permissions: ["embedOrdering:distributor:view"]
        }
      },
      {
        // Each distributor's own customers. Scoped by distributor, so the
        // same email can hold an account with two of them without their
        // data mixing. Created by the distributor, never self-registered.
        path: "customers",
        component: (resolve) => require(["@/views/embedOrdering/customers"], resolve),
        name: "EmbedCustomers",
        meta: {
          title: "Customers",
          icon: "el-icon-user",
          permissions: ["embedOrdering:customer:view"]
        }
      },
      {
        // The catalogue behind the widget: upload an image, draw polygon
        // hotspots, link products, publish.
        path: "/imobile/explodedDiagrams",
        component: (resolve) => require(["@/views/imobile/explodedDiagrams/index"], resolve),
        name: "ExplodedDiagrams",
        meta: {
          title: "Exploded Diagrams",
          icon: "el-icon-picture-outline",
          permissions: ["exploded:diagram:manage"]
        }
      }
    ]
  },
  {
    // ExEngine group — Devices + Accessories sub-sections. Structure scaffold;
    // pages are placeholders for now. NOTE: no permissions/roles set yet, so it
    // group renders for anyone whose permissions keep at least one child:
    // Devices/Accessories are exengine:* (admin-only), Scraper is
    // refurb:offer:view (admin, iMobile Admin, Phone Supplier).
    path: "/exengine",
    component: Layout,
    redirect: "noRedirect",
    hidden: false,
    alwaysShow: true,
    meta: { title: "ExEngine", icon: "el-icon-cpu" },
    children: [
      {
        path: "devices",
        component: (resolve) => require(["@/components/ParentView"], resolve),
        redirect: "noRedirect",
        alwaysShow: true,
        meta: { title: "Devices", icon: "el-icon-mobile-phone" },
        children: [
          {
            path: "/exengine/devices/insights",
            component: (resolve) => require(["@/views/exengine/devices/insights/index"], resolve),
            name: "ExEngineInsights",
            // Admin-only for now — only admin's wildcard carries exengine:*.
            meta: { title: "Insights", icon: "el-icon-data-analysis", permissions: ["exengine:insights:view"] }
          }
        ]
      },
      {
        path: "accessories",
        component: (resolve) => require(["@/components/ParentView"], resolve),
        redirect: "noRedirect",
        alwaysShow: true,
        meta: { title: "Accessories", icon: "el-icon-headset" },
        children: [
          {
            // Placeholder so the Accessories tab renders — rename / replace when
            // its real pages are defined.
            path: "/exengine/accessories/overview",
            component: (resolve) => require(["@/views/exengine/accessories/overview/index"], resolve),
            name: "ExEngineAccessoriesOverview",
            meta: { title: "Overview", icon: "el-icon-menu", permissions: ["exengine:accessories:view"] }
          }
        ]
      },
      {
        // Scraper — scraped refurbished-market data (Reebelo / JB) from the
        // external MySQL DB. Moved here from the retired Refurbished Phones
        // group; the /refurbished/* URLs are kept so links keep working.
        path: "scraper",
        component: (resolve) => require(["@/components/ParentView"], resolve),
        redirect: "noRedirect",
        alwaysShow: true,
        meta: { title: "Scraper", icon: "el-icon-connection" },
        children: [
          {
            path: "/refurbished/scraper/dashboard",
            component: (resolve) => require(["@/views/refurbished/dashboard"], resolve),
            name: "RefurbishedDashboard",
            meta: {
              title: "Dashboard",
              icon: "el-icon-data-analysis",
              permissions: ["refurb:offer:view"]
            }
          },
          {
            path: "/refurbished/scraper/reebelo",
            component: (resolve) => require(["@/views/refurbished/list"], resolve),
            name: "RefurbishedList",
            meta: {
              title: "Reebelo",
              icon: "el-icon-tickets",
              permissions: ["refurb:offer:view"]
            }
          }
        ]
      }
    ]
  },
  // (Consignment now lives inside the Refurbished Device group above; the
  // /consignment/* page URLs are unchanged.)
  {
    path: "/tools",
    component: Layout,
    redirect: "noRedirect",
    hidden: false,
    alwaysShow: false,
    // Single visible child with alwaysShow:false renders as a top-level item.
    // The child's meta carries the role gate; only Admin, iMobile Admin,
    // iMobile Warehouse and iMobile Front Desk (2026-10-05) see the menu link
    // and can resolve the route.
    meta: { title: "Tools", icon: "el-icon-magic-stick" },
    children: [
      {
        path: "",
        component: (resolve) => require(["@/views/tools/index"], resolve),
        name: "Tools",
        meta: {
          title: "Tools",
          icon: "el-icon-magic-stick",
          roles: ["admin", "imobile-admin", "imobile-warehouse", "imobile-front-desk"]
        }
      },
      {
        // Route-based tool — opens as a full page rather than a dialog.
        // Hidden from the sidebar; the tool is launched via its card on
        // the /tools index page.
        path: "locationMonitoring",
        component: (resolve) => require(["@/views/tools/locationMonitoring"], resolve),
        name: "ToolsLocationMonitoring",
        hidden: true,
        meta: {
          title: "Location Monitoring",
          activeMenu: "/tools",
          roles: ["admin", "imobile-admin", "imobile-warehouse", "imobile-front-desk"]
        }
      }
    ]
  },
  {
    path: "/system",
    component: Layout,
    redirect: "noRedirect",
    hidden: false,
    alwaysShow: true,
    meta: { title: "System", icon: "el-icon-setting" },
    children: [
      {
        // AI Agent — agentic Claude chat over the business data. Moved here
        // from the retired Refurbished Phones group; URL kept as
        // /refurbished/ask so existing links (e.g. PhoneSupplierHome) work.
        path: "/refurbished/ask",
        component: (resolve) => require(["@/views/refurbished/ask"], resolve),
        name: "RefurbishedAsk",
        meta: {
          title: "AI Agent",
          icon: "el-icon-chat-line-round",
          permissions: ["ai:query:use"]
        }
      },
      {
        // Agent Skills — admin-authored knowledge base the AI Agent consults.
        path: "/refurbished/ai-skills",
        component: (resolve) => require(["@/views/refurbished/aiSkills"], resolve),
        name: "RefurbishedAiSkills",
        meta: {
          title: "Agent Skills",
          icon: "el-icon-notebook-2",
          // Separate from ai:query:use so chat-only roles (Phone Supplier)
          // don't see the knowledge base.
          permissions: ["ai:skills:manage"]
        }
      },
      {
        path: "users",
        component: (resolve) => require(["@/views/system/users/index"], resolve),
        name: "SystemUsers",
        meta: {
          title: "Users",
          icon: "peoples",
          permissions: ["system:user:manage"]
        }
      },
      {
        // Widget Setting — admin CRUD for the per-widget allowlist
        // the public /widget/* endpoints consult on every submission.
        // Same permission as Users (system:user:manage) since both
        // control who can talk to the backend.
        //
        // Path / component name / API URL stay as "widgetOrigin"
        // (those are internal stable identifiers); only the display
        // title is "Widget Setting".
        path: "widgetOrigin",
        component: (resolve) => require(["@/views/system/widgetOrigin/index"], resolve),
        name: "SystemWidgetOrigin",
        meta: {
          title: "Widget Setting",
          icon: "el-icon-link",
          permissions: ["system:user:manage"]
        }
      }
    ]
  }
];

// 动态路由，基于用户权限动态去加载
export const dynamicRoutes = [];

// 防止连续点击多次路由报错
let routerPush = Router.prototype.push;
let routerReplace = Router.prototype.replace;
// push
Router.prototype.push = function push(location) {
  return routerPush.call(this, location).catch((err) => err);
};
// replace
Router.prototype.replace = function push(location) {
  return routerReplace.call(this, location).catch((err) => err);
};

export default new Router({
  mode: "history", // 去掉url中的#
  scrollBehavior: () => ({ y: 0 }),
  // Register common + gated module routes. The sidebar and the navigation
  // guard filter the gated ones by the user's permissions.
  routes: constantRoutes.concat(moduleRoutes),
});
