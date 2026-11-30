import "@/index.css";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { Toaster } from "@/components/ui/sonner";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import HelpButton from "@/components/HelpButton";
import HomePage from "@/pages/HomePage";
import GamesPage from "@/pages/GamesPage";
import BookingPage from "@/pages/BookingPage";
import ConfirmationPage from "@/pages/ConfirmationPage";
import AdminLoginPage from "@/pages/AdminLoginPage";
import AdminPage from "@/pages/AdminPage";
import TestimonialsPage from "@/pages/TestimonialsPage";
import LocationPage from "@/pages/LocationPage";
import ReschedulePage from "@/pages/ReschedulePage";
import WalletPage from "@/pages/WalletPage";
import DeliveryPage from "@/pages/DeliveryPage";
import JoinUsPage from "@/pages/JoinUsPage";
import TableReservationPage from "@/pages/TableReservationPage";
import CaissePage from "@/pages/CaissePage";
import CaisseLayoutDemo from "@/pages/CaisseLayoutDemo";
import StockPage from "@/pages/StockPage";
import ProformaPublicView from "@/pages/ProformaPublicView";
import PublicTicketPage from "@/pages/PublicTicketPage";
import VerifyBulletinPage from "@/pages/VerifyBulletinPage";
import LotteryPublicPage from "@/pages/LotteryPublicPage";
import LotteryLivePage from "@/pages/LotteryLivePage";

function App() {
  return (
    <div className="min-h-screen bg-dark-bg">
      <BrowserRouter>
        <Routes>
          {/* Standalone Caisse - No navbar/footer */}
          <Route path="/caisse" element={<CaissePage />} />
          <Route path="/caisse-layouts" element={<CaisseLayoutDemo />} />
          <Route path="/stock" element={<StockPage />} />
          {/* Public proforma view (QR code target) — no navbar/footer */}
          <Route path="/proforma/:id" element={<ProformaPublicView />} />
          {/* Public ticket view (QR code on BON CLIENT) — review & feedback */}
          <Route path="/ticket/:id" element={<PublicTicketPage />} />
          {/* Public bulletin verification (QR code on payslip PDF) */}
          <Route path="/verify-bulletin/:bulletin_no" element={<VerifyBulletinPage />} />
          {/* Tirage au sort — page publique + écran de tirage en direct */}
          <Route path="/tirage" element={<LotteryPublicPage />} />
          <Route path="/tirage/:slug" element={<LotteryPublicPage />} />
          <Route path="/tirage/:slug/live" element={<LotteryLivePage />} />
          
          {/* Main website with navbar/footer */}
          <Route path="/*" element={
            <>
              <Navbar />
              <main>
                <Routes>
                  <Route path="/" element={<HomePage />} />
                  <Route path="/games" element={<GamesPage />} />
                  <Route path="/booking" element={<BookingPage />} />
                  <Route path="/booking/confirmation" element={<ConfirmationPage />} />
                  <Route path="/admin" element={<AdminLoginPage />} />
                  <Route path="/admin/dashboard" element={<AdminPage />} />
                  <Route path="/avis" element={<TestimonialsPage />} />
                  <Route path="/location" element={<LocationPage />} />
                  <Route path="/reprogrammer" element={<ReschedulePage />} />
                  <Route path="/provision" element={<WalletPage />} />
                  <Route path="/livraison" element={<DeliveryPage />} />
                  <Route path="/rejoindre" element={<JoinUsPage />} />
                  <Route path="/reserver-table" element={<TableReservationPage />} />
                </Routes>
              </main>
              <Footer />
              <HelpButton />
            </>
          } />
        </Routes>
        <Toaster position="top-right" richColors />
      </BrowserRouter>
    </div>
  );
}

export default App;
