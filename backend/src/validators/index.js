import { body } from 'express-validator';
import { PHONE_REGEX, DISTRICTS, cleanPhone, provinceOf } from '../utils/locations.js';

const text = (field, label, max = 100) => body(field).isString().withMessage(`${label} is required`).bail().trim().notEmpty().withMessage(`${label} is required`).isLength({ max }).withMessage(`${label} is too long`);
const optional = (field, max = 100) => body(field).optional({ values: 'falsy' }).isString().trim().isLength({ max });
const email = () => body('email').isString().bail().trim().isEmail().withMessage('Enter a valid email address').customSanitizer((v) => v.toLowerCase());
const phone = (field = 'phone') => body(field).isString().withMessage('Phone number is required').bail().customSanitizer(cleanPhone).matches(PHONE_REGEX).withMessage('Enter a valid Sri Lankan phone number (e.g. 0771234567)');
export const strongPassword = (field = 'password') => body(field)
  .isString().bail()
  .isLength({ min: 8, max: 72 }).withMessage('Password must be 8-72 characters')
  .matches(/[a-z]/).withMessage('Password needs a lowercase letter')
  .matches(/[A-Z]/).withMessage('Password needs an uppercase letter')
  .matches(/\d/).withMessage('Password needs a number')
  .matches(/[^A-Za-z0-9]/).withMessage('Password needs a symbol');
const confirm = (field = 'password') => body('confirmPassword').custom((v, { req }) => v === req.body[field]).withMessage('Passwords do not match');

export const register = [text('firstName', 'First name', 60), text('lastName', 'Last name', 60), email(), phone(), strongPassword(), confirm(),
  body('acceptTerms').custom((v) => v === true || v === 'true').withMessage('You must accept the terms and conditions')];
export const login = [email(), body('password').isString().notEmpty().withMessage('Password is required'), body('remember').optional().isBoolean().toBoolean()];
export const forgot = [email()];
export const reset = [body('token').isString().isLength({ min: 20, max: 200 }), strongPassword(), confirm()];
export const changePassword = [body('currentPassword').isString().notEmpty().withMessage('Enter your current password'), strongPassword('newPassword'), confirm('newPassword')];
export const profile = [text('firstName', 'First name', 60), text('lastName', 'Last name', 60), phone()];
export const address = [
  optional('label', 40), text('firstName', 'First name', 60), text('lastName', 'Last name', 60), phone(),
  body('altPhone').optional({ values: 'falsy' }).customSanitizer(cleanPhone).matches(PHONE_REGEX).withMessage('Alternative phone is not valid'),
  text('houseNo', 'House number', 40), text('street', 'Street address', 150), optional('building'), text('city', 'City', 80),
  body('district').isIn(DISTRICTS).withMessage('Choose a district'),
  body('province').custom((v, { req }) => v === provinceOf(req.body.district)).withMessage('Province does not match the district'),
  optional('postalCode', 10), optional('instructions', 500), body('isDefault').optional().isBoolean().toBoolean(),
];
export const cartItem = [body('productId').isMongoId(), body('variantId').isMongoId(), body('quantity').isInt({ min: 1, max: 20 }).withMessage('Quantity must be between 1 and 20').toInt()];
export const subscribe = [email()];
