import {Suspense} from "react";
import "@/styles/globals.css";
import "@/components/Navigation/navigation.module.css";
import "@/components/ThemeToggle/style.module.css";
import "@/components/ArticleCard.module.css";
import "@/app/admin/admin.module.css";
import {siteConfig} from "@/lib/constants";
import Navigation from "@/components/Navigation";
import {getCategoryStats, getCategories} from "@/lib/posts.server";
import {Metadata} from "next";
import {Providers} from "@/components/Providers";
import {ThemeToggle} from "@/components/ThemeToggle";
import CategorySidebar from "@/components/CategorySidebar";
import NavigationLoading from "@/components/NavigationLoading";
import MobileTapFix from "@/components/MobileTapFix";

import styles from "./layout.module.css";

// 页面数据来自 KV，禁止 vinext 把页面缓存在 isolate 内存中，否则增改删后显示旧页面
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
    title: {
        default: siteConfig.title,
        template: `%s | ${siteConfig.title}`
    },
    description: siteConfig.description,
    metadataBase: new URL('https://blog.qfdk.me'),
    icons: {
        icon: '/favicon.ico',
    },
    other: {
        'mobile-web-app-capable': 'yes',
        'apple-mobile-web-app-status-bar-style': 'default',
        'format-detection': 'telephone=no',
    }
};

// 不要禁止缩放（userScalable: false 或 maximumScale 小于 5）：低视力用户要靠放大看清内容。
// 连点导航时误触双击放大由 globals.css 里 body 的 touch-action 处理；后台输入框在触屏上用 16px，
// iOS 聚焦时不会自动放大（admin.module.css 末尾）。
export const viewport = {
    width: 'device-width',
    initialScale: 1,
    themeColor: [
        { media: '(prefers-color-scheme: light)', color: 'white' },
        { media: '(prefers-color-scheme: dark)', color: '#0f172a' },
    ]
};

const SidebarWrapper = async () => {
    const [categoryStats, categories] = await Promise.all([getCategoryStats(), getCategories()]);
    return <CategorySidebar key="sidebar" categories={categories} categoryStats={categoryStats}/>;
};

const SidebarSkeleton = () => {
    const categoryItems = [1, 2, 3, 4, 5];
    const friendItems = [1, 2, 3];
    const widths = [
        styles.sidebarSkeletonItemWide,
        styles.sidebarSkeletonItemMedium,
        styles.sidebarSkeletonItemShort,
        styles.sidebarSkeletonItemMedium,
        styles.sidebarSkeletonItemWide
    ];
    return (
        <>
            <div className="widget">
                <h3>分类</h3>
                <div className={styles.sidebarSkeleton}>
                    <ul className={styles.sidebarSkeletonList}>
                        {categoryItems.map((item, index) => (
                            <li
                                key={item}
                                className={`${styles.skeletonLine} ${styles.sidebarSkeletonItem} ${widths[index]} ${styles.skeletonLineAnimated}`}
                                aria-hidden="true"
                            ></li>
                        ))}
                    </ul>
                </div>
            </div>
            <div className="widget">
                <h3>友情链接</h3>
                <div className={styles.sidebarSkeleton}>
                    <ul className={styles.sidebarSkeletonList}>
                        {friendItems.map((item, index) => (
                            <li
                                key={item}
                                className={`${styles.skeletonLine} ${styles.sidebarSkeletonItem} ${widths[index]} ${styles.skeletonLineAnimated}`}
                                aria-hidden="true"
                            ></li>
                        ))}
                    </ul>
                </div>
            </div>
        </>
    );
};

// 分页是普通 <a>（整页跳转），悬停时让浏览器预取下一页文档。只匹配分页：Link 点击走客户端路由，
// 文档预取会被丢弃。必须服务端渲染在 head 里，客户端插入的不生效。
const SPECULATION_RULES = JSON.stringify({
    prefetch: [{source: "document", where: {selector_matches: "[data-pagination] a"}, eagerness: "moderate"}],
});

export default function RootLayout({children}: {
    children: React.ReactNode
}) {
    return (
        <html lang="zh-CN" suppressHydrationWarning>
        <head>
            <script dangerouslySetInnerHTML={{
                __html: `
                    (function() {
                        var d = document.documentElement;
                        var theme = localStorage.getItem('theme');
                        if (theme === 'dark' || (!theme && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
                            d.classList.add('dark');
                        }
                        if (location.pathname.startsWith('/admin')) {
                            d.classList.add('admin-mode');
                        }
                    })();
                `
            }} />
            <script type="speculationrules" dangerouslySetInnerHTML={{__html: SPECULATION_RULES}}/>
            <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
            <link rel="apple-touch-icon-precomposed" href="/apple-touch-icon.png" />
        </head>
        <body suppressHydrationWarning>
        <Providers>
            <div className="container">
                <header>
                    <h1>{siteConfig.title}</h1>
                    <p>{siteConfig.description}</p>
                    <div className={styles.headerActions}>
                        <ThemeToggle/>
                    </div>
                </header>
                <Navigation/>

                <main className="layout with-sidebar">
                    <div id="content-area" className={styles.contentWrapper}>
                        {children}
                    </div>
                    <aside>
                        <Suspense fallback={<SidebarSkeleton/>}>
                            <SidebarWrapper/>
                        </Suspense>
                    </aside>
                </main>

                <footer>
                    <p>{siteConfig.footer}</p>
                    <p className={styles.footerMeta}>
                        Powered by <a href="https://github.com/cloudflare/vinext" target="_blank" rel="noopener noreferrer">Vinext</a>
                        {' '}v{__VINEXT_VERSION__} ({__GIT_HASH__})
                    </p>
                </footer>
            </div>
            <Suspense fallback={null}>
                <NavigationLoading />
            </Suspense>
            <MobileTapFix />
        </Providers>
        </body>
        </html>
    );
}
