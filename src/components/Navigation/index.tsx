"use client";
import styles from "./navigation.module.css";
import Archive from "lucide-react/dist/esm/icons/archive";
import Home from "lucide-react/dist/esm/icons/home";
import LinkIcon from "lucide-react/dist/esm/icons/link";
import Tag from "lucide-react/dist/esm/icons/tag";
import User from "lucide-react/dist/esm/icons/user";
import {siteConfig} from "@/lib/constants";
import Link from "next/link";
import {usePathname} from "next/navigation";

const IconMap = {
    Home,
    Archive,
    Tag,
    User,
    Link: LinkIcon
} as const;

type IconName = keyof typeof IconMap;

export default function Navigation() {
    // 服务端渲染时 usePathname() 已经是当前路径，高亮直接输出在 HTML 里。不要等挂载后再加：
    // 那样首屏先出现没有高亮的导航，下划线再淡入，刷新时看着像页面还没加载完。
    const pathname = usePathname();

    return (
        <nav className={styles.nav}>
            {siteConfig.nav.map(item => {
                const Icon = IconMap[item.icon as IconName];
                const isActive = pathname === item.href;

                return (
                    <Link
                        key={item.href}
                        href={item.href}
                        prefetch={true}
                        className={`${styles.navItem} ${isActive ? styles.active : ""}`}
                    >
                        <div className={styles.iconWrapper}>
                            <Icon size={18} className={styles.icon} />
                            <span className={styles.label}>{item.label}</span>
                            <div className={styles.activeIndicator} />
                        </div>
                    </Link>
                );
            })}
        </nav>
    );
}
