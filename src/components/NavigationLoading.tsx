"use client";
import {useEffect} from 'react';
import {usePathname} from 'next/navigation';
import NProgress from 'nprogress';

NProgress.configure({
    showSpinner: false,
    speed: 300,
    minimum: 0.2,
    trickleSpeed: 100,
});

// 站内跳转一般 40–60ms 就完成（目标页面已经预取）。进度条从出现到淡出要几百毫秒，每次点击都闪一下，
// 反而让人觉得在加载。所以点击后先等一会儿，到时还没跳完才显示。
const SHOW_DELAY_MS = 150;
let showTimer: ReturnType<typeof setTimeout> | undefined;

function startProgress() {
    clearTimeout(showTimer);
    showTimer = setTimeout(() => NProgress.start(), SHOW_DELAY_MS);
}

function finishProgress() {
    clearTimeout(showTimer);
    NProgress.done();
}

function shouldShowProgress(event: MouseEvent, link: HTMLAnchorElement): boolean {
    // 按着修饰键点击、target 指向别的窗口、下载链接：当前页不会跳转，进度条一旦开始就停不下来
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false;
    if ((link.target && link.target !== '_self') || link.hasAttribute('download')) return false;
    const href = link.getAttribute('href');
    if (!href || href.startsWith('http') || href.startsWith('//') || href.startsWith('#')) return false;
    if (href === window.location.pathname + window.location.search) return false;
    if (link.getAttribute('aria-disabled') === 'true') return false;
    if (link.closest('[data-pagination]')) return false;
    return true;
}

export default function NavigationLoading() {
    const pathname = usePathname();

    // 路由切换完成时结束进度条（覆盖没有 PageReady 的页面，如后台和 not-found）
    useEffect(() => {
        finishProgress();
    }, [pathname]);

    useEffect(() => {
        window.addEventListener('page-ready', finishProgress);
        window.addEventListener('popstate', finishProgress);

        const handleClick = (e: MouseEvent) => {
            const link = (e.target as HTMLElement).closest('a');
            if (!link || !shouldShowProgress(e, link)) return;
            startProgress();
        };
        document.addEventListener('click', handleClick, true);

        return () => {
            window.removeEventListener('page-ready', finishProgress);
            window.removeEventListener('popstate', finishProgress);
            document.removeEventListener('click', handleClick, true);
        };
    }, []);

    return null;
}
