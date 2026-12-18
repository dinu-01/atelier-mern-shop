import { Field } from './ui';
import { useFetch } from '../../hooks';
import { rules } from '../../pages/auth/AuthPages';

export const EMPTY_ADDRESS = { firstName: '', lastName: '', phone: '', altPhone: '', houseNo: '', street: '', building: '', city: '', district: '', province: '', postalCode: '', instructions: '' };
export const pickAddress = (a = {}) => Object.fromEntries(Object.keys(EMPTY_ADDRESS).map((k) => [k, a[k] || '']));

/** Delivery address inputs bound to a react-hook-form instance. */
export default function AddressFields({ form, withName = true }) {
  const { register, watch, setValue, formState: { errors } } = form;
  const { data } = useFetch('/meta');
  const provinces = data?.provinces || {};
  const district = watch('district');
  const province = Object.entries(provinces).find(([, list]) => list.includes(district))?.[0] || '';
  const f = (name, label, rule, props) => <Field label={label} error={errors[name]?.message} {...props} {...register(name, rule)} />;
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {withName && <>
        {f('firstName', 'Recipient first name', rules.required('First name'))}
        {f('lastName', 'Recipient last name', rules.required('Last name'))}
        {f('phone', 'Recipient phone', rules.phone, { type: 'tel' })}
        {f('altPhone', 'Alternative phone (optional)', { validate: (v) => !v || rules.phone.validate(v) }, { type: 'tel' })}
      </>}
      {f('houseNo', 'House number', rules.required('House number'))}
      {f('street', 'Street address', rules.required('Street address'), { autoComplete: 'street-address' })}
      {f('building', 'Apartment or building (optional)')}
      {f('city', 'City', rules.required('City'), { autoComplete: 'address-level2' })}
      <Field label="District" as="select" error={errors.district?.message} {...register('district', {
        required: 'Choose a district',
        onChange: (e) => setValue('province', Object.entries(provinces).find(([, l]) => l.includes(e.target.value))?.[0] || ''),
      })} key={data ? 'ready' : 'loading'}>
        <option value="">Choose a district</option>
        {Object.values(provinces).flat().sort().map((d) => <option key={d}>{d}</option>)}
      </Field>
      <div>
        <p className="label">Province</p>
        <p className="input bg-soft" aria-live="polite">{province || 'Set by district'}</p>
        <input type="hidden" {...register('province')} />
      </div>
      {f('postalCode', 'Postal code (optional)', undefined, { autoComplete: 'postal-code', maxLength: 10 })}
      <Field className="sm:col-span-2" label="Delivery instructions (optional)" as="textarea" rows={2} maxLength={500} {...register('instructions')} />
    </div>
  );
}

export const AddressText = ({ a }) => (
  <address className="text-sm not-italic leading-6 text-neutral-700">
    {a.firstName} {a.lastName}<br />
    {[a.houseNo, a.building, a.street].filter(Boolean).join(', ')}<br />
    {[a.city, a.district, a.province, a.postalCode].filter(Boolean).join(', ')}<br />
    {[a.phone, a.altPhone].filter(Boolean).join(' / ')}
    {a.instructions && <><br /><span className="text-muted">{a.instructions}</span></>}
  </address>
);
