"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CalendarClock,
  Database,
  Eye,
  EyeOff,
  FileQuestion,
  KeyRound,
  Lock,
  Mail,
} from "lucide-react";
import { signIn } from "@/lib/auth/auth-client";
import { localizeAuthError } from "@/lib/auth/localize-auth-error";
import { useNavigationStatus } from "@/components/layout/navigation-progress";
import {
  BreezeWisps,
  FallingLeavesOverlay,
} from "@/components/nature/nature-ambient-layer";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { InfoTooltip } from "@/components/ui/info-tooltip";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/toast";

const STUDIO_HIGHLIGHTS = [
  {
    icon: FileQuestion,
    title: "Số hóa đề thi và phòng thi tập trung",
    detail: "Đối chiếu ảnh gốc từng câu, hỗ trợ phím tắt 1-4 toàn màn hình.",
  },
  {
    icon: Database,
    title: "Phòng thực hành SQL tách biệt",
    detail: "Chấm truy vấn tự động và so sánh kết quả chi tiết từng ô.",
  },
  {
    icon: BookOpen,
    title: "Chấm tự luận từ giáo trình của bạn",
    detail: "Chấm theo 3 mức độ kèm liên kết thẳng tới số trang tài liệu gốc.",
  },
  {
    icon: CalendarClock,
    title: "Lịch ôn tập tự động theo ngày thi",
    detail: "Chia phiên học 25 phút hợp lý và tự điều chỉnh lịch nhắc ôn.",
  },
] as const;

export default function LoginPage() {
  const router = useRouter();
  const { navigate } = useNavigationStatus();
  const { toast } = useToast();
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [googleLoading, setGoogleLoading] = React.useState(false);

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setLoading(true);
    try {
      const res = await signIn.email({
        email: email.trim(),
        password,
        callbackURL: "/dashboard",
      });
      if (res.error) {
        const msg = localizeAuthError(
          res.error.message,
          "Email hoặc mật khẩu không chính xác."
        );
        setErrorMsg(msg);
        toast.error("Đăng nhập chưa thành công", msg);
        return;
      }
      toast.success("Đăng nhập thành công");
      navigate("/dashboard");
      router.refresh();
    } catch {
      const msg = "Không thể kết nối máy chủ đăng nhập. Vui lòng thử lại.";
      setErrorMsg(msg);
      toast.error("Mất kết nối máy chủ", msg);
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setErrorMsg(null);
    setGoogleLoading(true);
    try {
      const res = await signIn.social({
        provider: "google",
        callbackURL: "/dashboard",
      });
      if (res?.error) {
        setErrorMsg(
          localizeAuthError(
            res.error.message,
            "Đăng nhập Google thất bại hoặc chưa cấu hình Google OAuth."
          )
        );
      }
    } catch {
      setErrorMsg("Không thể khởi tạo đăng nhập Google OAuth.");
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <div className="nature-canvas-bg flex min-h-screen flex-col px-4 py-6 sm:px-6 sm:py-8">
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between pb-6">
        <Link
          href="/"
          className="flex items-center gap-2.5 font-bold text-[var(--text-primary)]"
        >
          <Image
            src="/images/logo-kpractice.png"
            alt="Logo K-Practice"
            width={36}
            height={36}
            loading="eager"
            className="h-9 w-9 shrink-0 object-contain"
          />
          <span className="text-base tracking-tight">K-Practice</span>
        </Link>
        <Link
          href="/register"
          className="rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] shadow-sm transition-[background-color] duration-150 hover:bg-[var(--bg-surface-muted)]"
        >
          Tạo tài khoản
        </Link>
      </div>

      <div className="animate-route-enter mx-auto flex w-full max-w-5xl flex-1 items-center justify-center">
        <div className="grid w-full grid-cols-1 overflow-hidden rounded-[34px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-2.5 shadow-[var(--shadow-bento-float)] lg:grid-cols-12 lg:gap-3 lg:p-3">
          <aside className="relative hidden overflow-hidden rounded-[26px] bg-[var(--bg-editorial-deep)] p-8 text-white lg:col-span-5 lg:flex lg:flex-col lg:justify-between">
            <Image
              src="/images/nature/auth-valley-vista.png"
              alt="Thung lũng núi hồ thiên nhiên K-Practice"
              fill
              preload
              sizes="(max-width: 1024px) 0px, 420px"
              className="object-cover"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#13424E]/88 via-[#1D5F6E]/68 to-[#13424E]/92"
            />
            <BreezeWisps />
            <FallingLeavesOverlay />

            <div className="relative z-10 space-y-3">
              <h2 className="text-2xl font-bold leading-snug tracking-tight">
                Không gian ôn thi và thực hành SQL tập trung
              </h2>
              <p className="text-sm leading-6 text-white/85">
                Đăng nhập để tiếp tục lịch ôn tập, kho câu hỏi cá nhân và phòng
                thực hành SQL của riêng bạn.
              </p>
            </div>

            <ul className="relative z-10 mt-8 space-y-4">
              {STUDIO_HIGHLIGHTS.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.title} className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur-sm">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white">
                        {item.title}
                      </p>
                      <p className="text-xs leading-5 text-white/80">
                        {item.detail}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </aside>

          <div className="flex flex-col justify-center rounded-[26px] p-5 sm:p-8 lg:col-span-7">
            <div className="mx-auto w-full max-w-md space-y-6">
              <div className="space-y-1.5">
                <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                  Đăng nhập K-Practice
                </h1>
                <div className="flex items-center gap-1.5">
                  <p className="text-sm text-[var(--text-secondary)]">
                    Truy cập không gian ôn thi, thực hành SQL và lịch ôn tập cá
                    nhân.
                  </p>
                  <InfoTooltip
                    content="Hỗ trợ ôn tập ngắt quãng FSRS, chấm tự luận đối chiếu giáo trình RAG và sandbox MySQL 8.0 cô lập."
                  />
                </div>
              </div>

              {errorMsg && (
                <Alert variant="danger">
                  <AlertDescription className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{errorMsg}</span>
                  </AlertDescription>
                </Alert>
              )}

              <form onSubmit={handleEmailLogin} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="login-email">Email</Label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                    <Input
                      id="login-email"
                      type="email"
                      autoComplete="email"
                      required
                      placeholder="sinhvien@ptit.edu.vn"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="pl-10"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="login-password">Mật khẩu</Label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                    <Input
                      id="login-password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      required
                      minLength={8}
                      placeholder="Tối thiểu 8 ký tự"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="pl-10 pr-11"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={
                        showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"
                      }
                      className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-[var(--text-muted)] transition-[background-color,color] duration-150 hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                <Button
                  type="submit"
                  className="w-full"
                  loading={loading}
                  loadingText="Đang đăng nhập..."
                  disabled={googleLoading}
                >
                  <span>Đăng nhập bằng Email</span>
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </form>

              <div className="relative py-1">
                <div className="absolute inset-0 flex items-center">
                  <span className="w-full border-t border-[var(--border-default)]" />
                </div>
                <div className="relative flex justify-center text-xs uppercase">
                  <span className="bg-[var(--bg-surface)] px-3 text-[var(--text-muted)]">
                    Hoặc
                  </span>
                </div>
              </div>

              <Button
                type="button"
                variant="outline"
                loading={googleLoading}
                loadingText="Đang chuyển hướng Google..."
                disabled={loading}
                className="h-auto min-h-10 w-full whitespace-normal rounded-[18px] px-4 py-2.5 text-center leading-5"
                onClick={handleGoogleLogin}
              >
                <KeyRound className="h-4 w-4 shrink-0 text-[var(--brand-primary)]" />
                <span>Tiếp tục với Google (kèm quyền Drive Picker)</span>
              </Button>

              <p className="pt-2 text-center text-sm text-[var(--text-secondary)]">
                Chưa có tài khoản?{" "}
                <Link
                  href="/register"
                  className="font-semibold text-[var(--brand-primary)] hover:underline"
                >
                  Đăng ký ngay
                </Link>
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
