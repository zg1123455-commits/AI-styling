import "./style.css";
export const metadata = { title: "LookMuse · 私人妆发室" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
