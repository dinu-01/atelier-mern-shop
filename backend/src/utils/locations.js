export const PROVINCES = {
  Western: ['Colombo', 'Gampaha', 'Kalutara'],
  Central: ['Kandy', 'Matale', 'Nuwara Eliya'],
  Southern: ['Galle', 'Matara', 'Hambantota'],
  Northern: ['Jaffna', 'Kilinochchi', 'Mannar', 'Vavuniya', 'Mullaitivu'],
  Eastern: ['Batticaloa', 'Ampara', 'Trincomalee'],
  'North Western': ['Kurunegala', 'Puttalam'],
  'North Central': ['Anuradhapura', 'Polonnaruwa'],
  Uva: ['Badulla', 'Monaragala'],
  Sabaragamuwa: ['Ratnapura', 'Kegalle'],
};
export const DISTRICTS = Object.values(PROVINCES).flat();
export const provinceOf = (district) => Object.keys(PROVINCES).find((p) => PROVINCES[p].includes(district));
export const PHONE_REGEX = /^(?:\+94|0094|0)\d{9}$/;
export const cleanPhone = (s) => String(s || '').replace(/[\s-]/g, '');
