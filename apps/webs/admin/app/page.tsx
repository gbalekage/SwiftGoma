import { ThemeButton } from "@/components/global/theme-button";
import Image from "next/image";

export default function Home() {
  return (
    <div className="flex flex-col flex-1 items-center justify-center min-h-screen">
      Admin SwiftGoma
      <div>
        <ThemeButton />
      </div>
    </div>
  );
}
