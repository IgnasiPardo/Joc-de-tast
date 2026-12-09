import type { ReactNode } from "react";
export const metadata = { title: "Joc de tast", description: "Joc social de tast de vins" };
export default function Layout({children}:{children:ReactNode}) {
 return <html lang="ca"><body>{children}</body></html>;
}
