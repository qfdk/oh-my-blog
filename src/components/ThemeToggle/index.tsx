// components/ThemeToggle/index.tsx
"use client";

import {useTheme} from "next-themes";
import {Moon, Sun} from "lucide-react";
import styles from "./style.module.css";

// 开关在服务端直接输出：显示太阳还是月亮、滑块在左还是右，都由 CSS 按 <html> 上的 dark 类决定。
// dark 类由根布局 <head> 里的脚本在首次绘制前加上，所以第一帧就是对的。不要改回挂载后才渲染：
// 首屏会先缺一个开关，过一会儿再冒出来。
export function ThemeToggle() {
    const {setTheme} = useTheme();

    return (
        <button
            onClick={() => setTheme(document.documentElement.classList.contains("dark") ? "light" : "dark")}
            className={styles.switch}
            aria-label="Toggle theme"
        >
            <span className={styles.slider}>
                <Sun size={12} className={`${styles.icon} ${styles.sun}`}/>
                <Moon size={12} className={`${styles.icon} ${styles.moon}`}/>
            </span>
        </button>
    );
}
