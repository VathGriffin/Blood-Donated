// Login tokens: only real HS256 login tokens are accepted, and staff tokens follow the account as
// it is now (deleted → signed out, moved to another hospital → scoped to the new one at once).
const request = require('supertest');
const jwt = require('jsonwebtoken');
const app = require('../src/app');
const StaffUser = require('../src/staff/staff.model');
const Donor = require('../src/donor/donor.model');
const { createAdmin, createHospital, createHospitalStaff } = require('./helpers');

const bearer = (token) => ({ Authorization: `Bearer ${token}` });
const donorBody = { fullName: 'Dara', email: 'dara@test.com', phone: '0912345678', bloodType: 'O+', location: 'Phnom Penh' };

describe('staff tokens follow the account', () => {
  test('a deleted staff member is signed out at once', async () => {
    const { staff, token } = await createAdmin();
    expect((await request(app).get('/api/staff/me').set(bearer(token))).status).toBe(200);
    await StaffUser.findByIdAndDelete(staff._id);
    const res = await request(app).get('/api/staff/me').set(bearer(token));
    expect(res.status).toBe(401);
    expect(res.body.message).toMatch(/sign in again/i);
  });

  test('staff moved to another hospital only see the new hospital', async () => {
    const [hospitalA, hospitalB] = await Promise.all([createHospital(), createHospital({ name: 'Royal PP' })]);
    const { staff, token } = await createHospitalStaff(hospitalA._id);
    await StaffUser.findByIdAndUpdate(staff._id, { hospital: hospitalB._id });
    expect((await request(app).get(`/api/requests?hospital=${hospitalA._id}`).set(bearer(token))).status).toBe(403);
    expect((await request(app).get(`/api/requests?hospital=${hospitalB._id}`).set(bearer(token))).status).toBe(200);
  });

  test('hospital staff promoted to admin must sign in again before getting admin access', async () => {
    const hospital = await createHospital();
    const { staff, token } = await createHospitalStaff(hospital._id);
    await StaffUser.findByIdAndUpdate(staff._id, { role: 'admin', hospital: null });
    expect((await request(app).get('/api/contacts').set(bearer(token))).status).toBe(401);
  });
});

describe('only real login tokens are accepted', () => {
  test('the donor photo-upload token is not a login token', async () => {
    const { body } = await request(app).post('/api/donors').send(donorBody);
    expect(body.photoUploadToken).toBeTruthy();
    expect((await request(app).get('/api/user/me').set(bearer(body.photoUploadToken))).status).toBe(401);
    expect((await request(app).get('/api/requests').set(bearer(body.photoUploadToken))).status).toBe(401);
  });

  test('an unsigned ("alg: none") token is refused', async () => {
    const { staff } = await createAdmin();
    const forged = jwt.sign({ id: staff._id, role: 'admin' }, null, { algorithm: 'none' });
    expect((await request(app).get('/api/contacts').set(bearer(forged))).status).toBe(401);
  });
});

describe('PUT /api/donors/:id only changes the editable fields', () => {
  test('donation counts and history cannot be overwritten through an edit', async () => {
    const { token } = await createAdmin();
    const donor = await Donor.create({ ...donorBody, donationCount: 2 });
    const res = await request(app).put(`/api/donors/${donor._id}`).set(bearer(token))
      .send({ location: 'Siem Reap', donationCount: 99, donationHistory: [], photo: '/uploads/x.png' });
    expect(res.status).toBe(200);
    const saved = await Donor.findById(donor._id).lean();
    expect(saved.location).toBe('Siem Reap');
    expect(saved.donationCount).toBe(2);
    expect(saved.photo).toBeNull();
  });

  test('an unknown donor is a 404', async () => {
    const { token } = await createAdmin();
    expect((await request(app).put('/api/donors/64b0000000000000000000aa').set(bearer(token)).send({ location: 'X' })).status).toBe(404);
  });
});

describe('Google sign-in', () => {
  const axios = require('axios');
  afterEach(() => jest.restoreAllMocks());
  const googleProfile = (extra) => jest.spyOn(axios, 'get').mockResolvedValue({ data: { sub: 'g1', email: 'dara@test.com', name: 'Dara', ...extra } });

  test('refuses an email Google has not verified', async () => {
    googleProfile({ email_verified: false });
    expect((await request(app).post('/api/user/google').send({ accessToken: 'x' })).status).toBe(401);
  });

  test('signs in with a verified email', async () => {
    googleProfile({ email_verified: true });
    const res = await request(app).post('/api/user/google').send({ accessToken: 'x' });
    expect(res.status).toBe(200);
    expect(res.body.token).toBeTruthy();
  });
});
