import type { Metadata } from "next";
import { Outfit } from "next/font/google";
import "bootstrap-icons/font/bootstrap-icons.css";
import Navbar from "../components/Navbar";
import "./globals.css";

const outfit = Outfit({
  variable: "--font-outfit",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Splitly",
  description: "Pindai atau masukkan tagihan bersama dengan mudah.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="id"
      className={`${outfit.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <Navbar />
        {children}
      </body>
    </html>
  );
}
