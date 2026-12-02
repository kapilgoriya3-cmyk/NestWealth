const crypto = require('crypto');
const { OAuth2Client } = require('google-auth-library');
const User = require('../models/User');
const { generateToken } = require('../utils/jwt');
const { sanitizeUser } = require('../utils/sanitizeUser');

const GOOGLE_ISSUERS = new Set(['accounts.google.com', 'https://accounts.google.com']);

let googleClient = null;
let cachedGoogleClientId = null;
const getGoogleClient = (clientId) => {
  if (!googleClient || cachedGoogleClientId !== clientId) {
    googleClient = new OAuth2Client(clientId);
    cachedGoogleClientId = clientId;
  }
  return googleClient;
};

let customGoogleVerifier = null;
const verifyGoogleIdToken = async (credential, clientId) => {
  if (process.env.NODE_ENV === 'test' && customGoogleVerifier) {
    return await customGoogleVerifier(credential, clientId);
  }
  const client = getGoogleClient(clientId);
  const ticket = await client.verifyIdToken({
    idToken: credential,
    audience: clientId,
  });
  return ticket.getPayload();
};

// @desc    Register a new user (ALWAYS receives 'user' role)
// @route   POST /api/auth/register
// @access  Public
exports.register = async (req, res, next) => {
  try {
    const { name, email, password, phone } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Please provide full name, email address, and a secure password.',
      });
    }

    const trimmedName = name.trim();
    const trimmedEmail = email.trim().toLowerCase();

    if (password.length < 6) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 6 characters long.',
      });
    }

    const existingUser = await User.findOne({ email: trimmedEmail });
    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: 'An account with this email address already exists.',
      });
    }

    // STRICT SECURITY: Public registration ALWAYS assigns role: 'user'.
    const user = await User.create({
      name: trimmedName,
      email: trimmedEmail,
      password,
      phone: phone ? phone.trim() : '',
      role: 'user',
      status: 'Active',
      currency: 'INR',
      preferences: {
        currency: 'INR',
        emailNotifications: true,
        weeklyDigest: true,
        budgetAlerts: true,
      },
    });

    const token = generateToken(user._id, true);

    res.status(201).json({
      success: true,
      message: 'Account created successfully.',
      token,
      user: sanitizeUser(user),
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Login user & get token
// @route   POST /api/auth/login
// @access  Public
exports.login = async (req, res, next) => {
  try {
    const { email, password, rememberMe = true } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Please provide both your registered email and password.',
      });
    }

    const trimmedEmail = email.trim().toLowerCase();

    const user = await User.findOne({ email: trimmedEmail }).select('+password');
    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Invalid credentials. Email or password is incorrect.',
      });
    }

    const isMatch = await user.matchPassword(password);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: 'Invalid credentials. Email or password is incorrect.',
      });
    }

    if (user.status === 'Inactive') {
      return res.status(403).json({
        success: false,
        message: 'Your account has been deactivated. Please contact administrator.',
      });
    }

    const token = generateToken(user._id, Boolean(rememberMe));

    res.status(200).json({
      success: true,
      message: 'Logged in successfully.',
      token,
      user: sanitizeUser(user),
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get current user profile
// @route   GET /api/auth/me
// @access  Private
exports.getMe = async (req, res, next) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    res.status(200).json({
      success: true,
      user: sanitizeUser(user),
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Request password reset token
// @route   POST /api/auth/forgot-password
// @access  Public
exports.forgotPassword = async (req, res, next) => {
  try {
    const { email } = req.body;
    if (!email || !email.trim()) {
      return res.status(400).json({ success: false, message: 'Please provide your email address.' });
    }

    const user = await User.findOne({ email: email.trim().toLowerCase() });
    if (!user) {
      // Return generic success to avoid email enumeration
      return res.status(200).json({
        success: true,
        message: 'If an account exists for that email, reset instructions have been generated.',
      });
    }

    const rawToken = crypto.randomBytes(24).toString('hex');
    const hashedToken = crypto.createHash('sha256').update(rawToken).digest('hex');

    user.resetPasswordToken = hashedToken;
    user.resetPasswordExpire = new Date(Date.now() + 15 * 60 * 1000);
    await user.save({ validateBeforeSave: false });

    const payload = {
      success: true,
      message: 'Password reset token generated. It is valid for 15 minutes.',
    };

    // Expose token only outside production so local/demo environments work without SMTP
    if (process.env.NODE_ENV !== 'production') {
      payload.resetToken = rawToken;
    }

    res.status(200).json(payload);
  } catch (error) {
    next(error);
  }
};

// @desc    Reset password using token
// @route   POST /api/auth/reset-password
// @access  Public
exports.resetPassword = async (req, res, next) => {
  try {
    const { token, newPassword } = req.body;
    if (!token || !newPassword) {
      return res.status(400).json({
        success: false,
        message: 'Please provide the reset token and a new password.',
      });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 6 characters long.',
      });
    }

    const hashedToken = crypto.createHash('sha256').update(token.trim()).digest('hex');

    const user = await User.findOne({
      resetPasswordToken: hashedToken,
      resetPasswordExpire: { $gt: new Date() },
    }).select('+resetPasswordToken +resetPasswordExpire');

    if (!user) {
      return res.status(400).json({
        success: false,
        message: 'Invalid or expired password reset token.',
      });
    }

    user.password = newPassword;
    user.resetPasswordToken = undefined;
    user.resetPasswordExpire = undefined;
    await user.save();

    res.status(200).json({
      success: true,
      message: 'Password has been reset successfully. You can now sign in.',
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Sign in or register using Google ID token
// @route   POST /api/auth/google
// @access  Public
exports.googleLogin = async (req, res, next) => {
  try {
    const { credential, rememberMe = true } = req.body;
    const googleClientId = process.env.GOOGLE_CLIENT_ID ? process.env.GOOGLE_CLIENT_ID.trim() : '';

    if (!googleClientId) {
      return res.status(503).json({
        success: false,
        message: 'Google Sign-In is not configured on the server (missing GOOGLE_CLIENT_ID).',
      });
    }

    if (!credential || typeof credential !== 'string') {
      return res.status(400).json({
        success: false,
        message: 'Google credential token is required.',
      });
    }

    let payload;
    try {
      payload = await verifyGoogleIdToken(credential, googleClientId);
    } catch {
      return res.status(401).json({
        success: false,
        message: 'Invalid or expired Google Sign-In credential.',
      });
    }

    // Explicitly validate issuer, audience, expiration, subject, and verified email
    const nowSec = Math.floor(Date.now() / 1000);
    if (
      !payload ||
      !payload.sub ||
      !GOOGLE_ISSUERS.has(payload.iss) ||
      payload.aud !== googleClientId ||
      (typeof payload.exp === 'number' && payload.exp <= nowSec)
    ) {
      return res.status(401).json({
        success: false,
        message: 'Google Sign-In token validation failed.',
      });
    }

    if (!payload.email || !payload.email_verified) {
      return res.status(401).json({
        success: false,
        message: 'Google account email must be verified.',
      });
    }

    const email = payload.email.trim().toLowerCase();
    const googleId = String(payload.sub || '').trim();
    if (!googleId) {
      return res.status(401).json({
        success: false,
        message: 'Google Sign-In token validation failed.',
      });
    }
    const name = (payload.name || email.split('@')[0] || 'NestWealth User').trim().slice(0, 60);
    const picture = payload.picture || '';

    // 1. Find user strictly by verified Google `sub` identifier first
    let user = await User.findOne({ googleId });

    if (user) {
      if (user.status === 'Inactive') {
        return res.status(403).json({
          success: false,
          message: 'Your account has been deactivated. Please contact administrator.',
        });
      }

      if (!user.avatar && picture) {
        user.avatar = picture;
        await user.save();
      }
    } else {
      // 2. Look up existing account by verified normalized email and securely link Google identity
      const existingByEmail = await User.findOne({ email });
      if (existingByEmail) {
        if (existingByEmail.status === 'Inactive') {
          return res.status(403).json({
            success: false,
            message: 'Your account has been deactivated. Please contact administrator.',
          });
        }

        if (existingByEmail.googleId && existingByEmail.googleId !== googleId) {
          return res.status(409).json({
            success: false,
            message: 'This account is already linked to a different Google account.',
          });
        }

        const updateFields = { googleId };
        if (!existingByEmail.avatar && picture) {
          updateFields.avatar = picture;
        }

        try {
          user = await User.findOneAndUpdate(
            {
              _id: existingByEmail._id,
              $or: [{ googleId: { $exists: false } }, { googleId: null }, { googleId }],
            },
            { $set: updateFields },
            { new: true }
          );
        } catch (err) {
          if (err && err.code === 11000) {
            return res.status(409).json({
              success: false,
              message: 'This Google identity is already linked to another account.',
            });
          }
          throw err;
        }

        if (!user) {
          return res.status(409).json({
            success: false,
            message: 'This account is already linked to a different Google account.',
          });
        }
      } else {
        // 3. Create new Google user; STRICTLY enforce role: 'user'
        try {
          user = await User.create({
            name,
            email,
            googleId,
            authProvider: 'google',
            hasPassword: false,
            avatar: picture,
            role: 'user',
            status: 'Active',
            currency: 'INR',
            preferences: {
              currency: 'INR',
              emailNotifications: true,
              weeklyDigest: true,
              budgetAlerts: true,
            },
          });
        } catch (err) {
          if (err && err.code === 11000) {
            const existingGoogleUser = await User.findOne({ googleId });
            if (existingGoogleUser) {
              if (existingGoogleUser.status === 'Inactive') {
                return res.status(403).json({
                  success: false,
                  message: 'Your account has been deactivated. Please contact administrator.',
                });
              }
              user = existingGoogleUser;
            } else {
              return res.status(409).json({
                success: false,
                message: 'Google account conflict detected. Please try signing in again.',
              });
            }
          } else {
            throw err;
          }
        }
      }
    }

    const token = generateToken(user._id, Boolean(rememberMe));

    res.status(200).json({
      success: true,
      message: 'Signed in with Google successfully.',
      token,
      user: sanitizeUser(user),
    });
  } catch (error) {
    next(error);
  }
};

if (process.env.NODE_ENV === 'test') {
  exports._setGoogleVerifier = (fn) => {
    customGoogleVerifier = fn;
  };
}
