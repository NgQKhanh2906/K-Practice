"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Layers,
  Lock,
  Mail,
  ShieldCheck,
  User,
} from "lucide-react";
import { signIn, signUp } from "@/lib/auth/auth-client";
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

const ACCOUNT_BENEFITS = [
  {
    icon: ShieldCheck,
    title: "Bảo mật dữ liệu và khóa AI cá nhân",
    detail: "Khóa Gemini miễn phí của bạn được mã hóa trước khi lưu trữ an toàn.",
  },
  {
    icon: BookOpen,
    title: "Lưu giáo trình và đề thi riêng tư",
    detail: "Tất cả môn học, tài liệu và lịch sử làm bài gắn chặt theo tài khoản.",
  },
  {
    icon: Layers,
    title: "Lộ trình ôn tập và nhắc lịch FSRS",
    detail: "Tự động phân bổ phiên học theo ngày thi và lưu tiến độ ghi nhớ gắn theo tài khoản.",
  },
  {
    icon: CheckCircle2,
    title: "Chọn tài liệu trực tiếp từ Google Drive",
    detail: "Kết nối an toàn chỉ với quyền đọc đúng tệp PDF hoặc ảnh bạn chọn.",
  },
] as const;

export default function RegisterPage() {
  const router = useRouter();
  const { navigate } = useNavigationStatus();
  const { toast } = useToast();
  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [googleLoading, setGoogleLoading] = React.useState(false);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (password !== confirmPassword) {
      setErrorMsg("Mật khẩu xác nhận không khớp.");
      return;
    }

    setLoading(true);
    try {
      const res = await signUp.email({
        name: name.trim(),
        email: email.trim(),
        password,
        callbackURL: "/dashboard",
      });

      if (res.error) {
        const msg = localizeAuthError(
          res.error.message,
          "Không thể đăng ký tài khoản. Vui lòng thử lại."
        );
        setErrorMsg(msg);
        toast.error("Đăng ký chưa thành công", msg);
        return;
      }

      toast.success("Tạo tài khoản thành công");
      navigate("/dashboard");
      router.refresh();
    } catch {
      const msg = "Lỗi kết nối máy chủ khi đăng ký tài khoản.";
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
          href="/login"
          className="rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] shadow-sm transition-[background-color] duration-150 hover:bg-[var(--bg-surface-muted)]"
        >
          Đăng nhập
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
                Khởi tạo không gian ôn thi CNTT cá nhân
              </h2>
              <p className="text-sm leading-6 text-white/85">
                Thiết lập môn học kèm ngày thi, nhập đề từ PDF hoặc Google Drive
                và bắt đầu luyện tập ngay.
              </p>
            </div>

            <ul className="relative z-10 mt-8 space-y-4">
              {ACCOUNT_BENEFITS.map((item) => {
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
            <div className="mx-auto w-full max-w-md space-y-5">
              <div className="space-y-1.5">
                <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                  Tạo tài khoản K-Practice
                </h1>
                <div className="flex items-center gap-1.5">
                  <p className="text-sm text-[var(--text-secondary)]">
                    Kho học liệu, lịch ôn và khóa Gemini của bạn được lưu riêng
                    tư.
                  </p>
                  <InfoTooltip
                    content="Khóa Gemini BYOK được mã hóa AES-256-GCM trước khi lưu MySQL và không bao giờ trả bản rõ về trình duyệt."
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

              <form onSubmit={handleRegister} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="register-name">Họ và tên</Label>
                  <div className="relative">
                    <User className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                    <Input
                      id="register-name"
                      type="text"
                      required
                      maxLength={120}
                      placeholder="Nguyễn Văn An"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="pl-10"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="register-email">Email</Label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                    <Input
                      id="register-email"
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
                  <Label htmlFor="register-password">Mật khẩu</Label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                    <Input
                      id="register-password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="new-password"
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

                <div className="space-y-1.5">
                  <Label htmlFor="register-confirm">Xác nhận mật khẩu</Label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                    <Input
                      id="register-confirm"
                      type={showConfirmPassword ? "text" : "password"}
                      autoComplete="new-password"
                      required
                      minLength={8}
                      placeholder="Nhập lại mật khẩu"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="pl-10 pr-11"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      aria-label={
                        showConfirmPassword
                          ? "Ẩn mật khẩu xác nhận"
                          : "Hiện mật khẩu xác nhận"
                      }
                      className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-[var(--text-muted)] transition-[background-color,color] duration-150 hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                    >
                      {showConfirmPassword ? (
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
                  loadingText="Đang tạo tài khoản..."
                  disabled={googleLoading}
                >
                  <span>Đăng ký tài khoản</span>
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
                <span>Đăng ký nhanh với Google (kèm quyền Drive Picker)</span>
              </Button>

              <p className="pt-1 text-center text-sm text-[var(--text-secondary)]">
                Đã có tài khoản?{" "}
                <Link
                  href="/login"
                  className="font-semibold text-[var(--brand-primary)] hover:underline"
                >
                  Đăng nhập
                </Link>
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
