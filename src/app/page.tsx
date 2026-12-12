import Experience from "@/components/Experience";
import Footer from "@/components/Footer";
import Timetable from "@/components/Timetable";

export default function Home() {
  return (
    <main>
      <Experience>
        <Timetable />
        <Footer />
      </Experience>
    </main>
  );
}
