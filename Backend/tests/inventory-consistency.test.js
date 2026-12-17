// Stock and donation counts stay right when the same action arrives twice at once (double click,
// double QR scan, two staff members) — every write is one atomic, conditional update.
const request = require('supertest');
const app = require('../src/app');
const Inventory = require('../src/inventory/inventory.model');
const BloodRequest = require('../src/requests/blood-request.model');
const Appointment = require('../src/appointments/appointment.model');
const Donor = require('../src/donor/donor.model');
const { bearer, createDonor, createAdmin, createHospital, createHospitalStaff } = require('./helpers');

const approvedRequest = (hospital, unitsNeeded) => BloodRequest.create({
  hospitalName: hospital.name, hospital: hospital._id, patientName: 'P',
  bloodType: 'O+', unitsNeeded, urgency: 'High', reason: 'surgery', status: 'Approved',
});
// The tests below rely on the unique {hospital, bloodType} index. In a fresh test database
// Mongoose builds it in the background, so wait for it — otherwise parallel requests can beat it
// on a slow machine (CI) and create duplicate rows.
beforeAll(() => Inventory.init());

const times = (n, fn) => Promise.all(Array.from({ length: n }, fn));

describe('inventory adjust', () => {
  test('parallel +1s on a type the hospital has never tracked all count', async () => {
    const hospital = await createHospital();
    const { token } = await createHospitalStaff(hospital._id);
    const results = await times(10, () => request(app).patch('/api/inventory/O%2B/adjust').set(bearer(token)).send({ delta: 1 }));
    expect(results.every((r) => r.status === 200)).toBe(true);
    const rows = await Inventory.find({ hospital: hospital._id, bloodType: 'O+' }).lean();
    expect(rows).toHaveLength(1);
    expect(rows[0].units).toBe(10);
  });

  test('never goes below zero', async () => {
    const hospital = await createHospital();
    const { token } = await createHospitalStaff(hospital._id);
    await Inventory.create({ bloodType: 'A-', hospital: hospital._id, units: 2 });
    await times(5, () => request(app).patch('/api/inventory/A-/adjust').set(bearer(token)).send({ delta: -1 }));
    expect((await Inventory.findOne({ hospital: hospital._id, bloodType: 'A-' })).units).toBe(0);
  });

  test('rejects a blood type that does not exist', async () => {
    const { token } = await createAdmin();
    expect((await request(app).patch('/api/inventory/XYZ/adjust').set(bearer(token)).send({ delta: 1 })).status).toBe(400);
    expect((await request(app).put('/api/inventory/XYZ').set(bearer(token)).send({ units: 5 })).status).toBe(400);
    expect(await Inventory.countDocuments({ bloodType: 'XYZ' })).toBe(0);
  });

  test('an admin cannot write stock for a hospital that does not exist', async () => {
    const { token } = await createAdmin();
    const res = await request(app).put('/api/inventory/O%2B').set(bearer(token)).send({ units: 5, hospital: '64b0000000000000000000aa' });
    expect(res.status).toBe(404);
  });

  test('the central pool is set up once even when first loaded twice at the same time', async () => {
    await times(3, () => request(app).get('/api/inventory'));
    expect(await Inventory.countDocuments({ hospital: null })).toBe(8);
  });
});

describe('fulfilling a request twice at once', () => {
  test('takes the units out of stock only once', async () => {
    const hospital = await createHospital();
    await Inventory.create({ bloodType: 'O+', hospital: hospital._id, units: 10 });
    const { token } = await createHospitalStaff(hospital._id);
    const req = await approvedRequest(hospital, 3);
    const results = await times(3, () => request(app).patch(`/api/requests/${req._id}/fulfill`).set(bearer(token)));
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect((await Inventory.findOne({ hospital: hospital._id, bloodType: 'O+' })).units).toBe(7);
  });

  test('leaves the request Approved when there is not enough stock', async () => {
    const hospital = await createHospital();
    await Inventory.create({ bloodType: 'O+', hospital: hospital._id, units: 1 });
    const { token } = await createHospitalStaff(hospital._id);
    const req = await approvedRequest(hospital, 3);
    expect((await request(app).patch(`/api/requests/${req._id}/fulfill`).set(bearer(token))).status).toBe(409);
    const after = await BloodRequest.findById(req._id).lean();
    expect(after.status).toBe('Approved');
    expect(after.fulfilledAt).toBeNull();
    expect((await Inventory.findOne({ hospital: hospital._id, bloodType: 'O+' })).units).toBe(1);
  });
});

describe('checking in twice at once', () => {
  test('records the donation once', async () => {
    const hospital = await createHospital();
    const { token } = await createHospitalStaff(hospital._id);
    await createDonor({ email: 'd@test.com', donationCount: 2 });
    const appt = await Appointment.create({
      fullName: 'D', email: 'd@test.com', phone: '0987654321', bloodType: 'B-',
      date: '2026-09-01', time: '10:00', location: hospital.name, hospital: hospital._id, status: 'Confirmed',
    });
    const results = await times(3, () => request(app).patch(`/api/appointments/${appt._id}/check-in`).set(bearer(token)));
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    const donor = await Donor.findOne({ email: 'd@test.com' }).lean();
    expect(donor.donationCount).toBe(3);
    expect(donor.donationHistory).toHaveLength(1);
  });
});
