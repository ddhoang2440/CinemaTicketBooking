import { z } from 'zod';

export const registerSchema = z.object({
  body: z
    .object({
      email: z
        .string({ required_error: 'Email là bắt buộc' })
        .email('Email không hợp lệ')
        .toLowerCase() // Tự động chuẩn hóa email về chữ thường (R-03)
        .trim(),
      password: z
        .string({ required_error: 'Mật khẩu là bắt buộc' })
        .min(12, 'Mật khẩu phải có ít nhất 12 ký tự')
        .regex(/[A-Z]/, 'Mật khẩu phải có ít nhất 1 chữ hoa')
        .regex(/[a-z]/, 'Mật khẩu phải có ít nhất 1 chữ thường')
        .regex(/[0-9]/, 'Mật khẩu phải có ít nhất 1 chữ số'),
      fullName: z
        .string({ required_error: 'Họ tên là bắt buộc' })
        .min(2, 'Họ tên quá ngắn')
        .max(100, 'Họ tên quá dài')
        .trim(),
    })
    .strict(), // Chặn gửi thừa field (Chống Mass-Assignment theo SECURITY.md)
});

export const loginSchema = z.object({
  body: z
    .object({
      email: z.string().email('Email không hợp lệ').toLowerCase().trim(),
      password: z.string().min(1, 'Vui lòng nhập mật khẩu'),
    })
    .strict(),
});

export const googleLoginSchema = z.object({
  body: z
    .object({
      idToken: z
        .string()
        .min(1)
        .max(8192)
        .regex(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/),
    })
    .strict(),
});

export const verifyEmailSchema = z.object({
  body: z
    .object({
      verificationCode: z
        .string({ required_error: 'Mã xác thực là bắt buộc' })
        .regex(/^\d{6}$/, 'Mã xác thực phải gồm đúng 6 chữ số'),
    })
    .strict(),
});

export const resendVerificationSchema = z.object({
  body: z
    .object({
      email: z.string().email('Email không hợp lệ').toLowerCase().trim(),
    })
    .strict(),
});

export const forgotPasswordSchema = z.object({
  body: z
    .object({
      email: z.string().email('Email không hợp lệ').toLowerCase().trim(),
    })
    .strict(),
});

export const resetPasswordSchema = z.object({
  body: z
    .object({
      token: z.string().min(32).max(128),
      password: z
        .string()
        .min(12, 'Mật khẩu phải có ít nhất 12 ký tự')
        .regex(/[A-Z]/, 'Mật khẩu phải có ít nhất 1 chữ hoa')
        .regex(/[a-z]/, 'Mật khẩu phải có ít nhất 1 chữ thường')
        .regex(/[0-9]/, 'Mật khẩu phải có ít nhất 1 chữ số'),
    })
    .strict(),
});

// Type inference (Nếu bạn cần dùng ở Controller)
export type RegisterInput = z.infer<typeof registerSchema>['body'];
export type LoginInput = z.infer<typeof loginSchema>['body'];
export type GoogleLoginInput = z.infer<typeof googleLoginSchema>['body'];
