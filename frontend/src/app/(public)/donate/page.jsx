'use client';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import { useEffect, useState, useRef } from "react";
import {
  Container, Box, Typography, TextField, Button, Switch, Checkbox, FormControlLabel,
  useTheme, Alert, Avatar, CircularProgress,
} from "@mui/material";
import API_BASE from "@/lib/config";
import BloodtypeIcon from "@mui/icons-material/Bloodtype";
import WaterDropIcon from "@mui/icons-material/WaterDrop";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import AddAPhotoIcon from "@mui/icons-material/AddAPhoto";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import FavoriteIcon from "@mui/icons-material/Favorite";
import PeopleIcon from "@mui/icons-material/People";
import VerifiedUserIcon from "@mui/icons-material/VerifiedUser";
import AccessTimeIcon from "@mui/icons-material/AccessTime";
import PersonOutlineIcon from "@mui/icons-material/PersonOutline";
import HistoryIcon from "@mui/icons-material/History";
import FactCheckOutlinedIcon from "@mui/icons-material/FactCheckOutlined";
import FormatListNumberedIcon from "@mui/icons-material/FormatListNumbered";
import PlaceOutlinedIcon from "@mui/icons-material/PlaceOutlined";
import BadgeOutlinedIcon from "@mui/icons-material/BadgeOutlined";
import LockOutlinedIcon from "@mui/icons-material/LockOutlined";
import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import ErrorOutlineIcon from "@mui/icons-material/ErrorOutline";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import Panel from "../appointments/_components/Panel";
import { NeedHelp } from "../appointments/_components/SidePanels";
import { BLOOD_TYPES, C, radioKeyDown } from "../appointments/_components/booking";
import { formatDate, localToday } from "@/lib/format";
import { useUserAuth } from "@/store/UserAuthContext";
import { useI18n } from "@/i18n/I18nProvider";

// A donor's arm on the chair, giving blood.
const HERO_IMG =
  "https://images.unsplash.com/photo-1536856136534-bb679c52a9aa?auto=format&fit=crop&w=900&q=80";

const MAX_PHOTO_SIZE = 10 * 1024 * 1024; // must match Backend/src/donor/donor.routes.js multer limit

// Texts are in i18n/messages/donate.js; these keys pick them.
const HERO_POINTS = [
  { icon: <VerifiedUserIcon />, key: "safe" },
  { icon: <AccessTimeIcon />, key: "quick" },
  { icon: <PeopleIcon />, key: "impact" },
];

const ELIGIBILITY = ["age", "weight", "recent", "healthy"];

const PROCESS_STEPS = ["register", "contact", "screening", "donate"];

// Same rule as the donor model on the server (Backend/src/donor/donor.model.js), checked here
// first so the visitor gets the message in their own language.
const PHONE_RE = /^0\d{9,10}$/;
const PHOTO_MB = MAX_PHOTO_SIZE / (1024 * 1024);

const fieldSx = { "& .MuiOutlinedInput-root": { borderRadius: "10px" } };

// Required fields in page order; the first one with a problem gets focus on submit.
const FIELD_ORDER = ["bloodType", "fullName", "email", "phone", "location", "eligibility"];
const FOCUS_ID = {
  bloodType: "donate-bloodType", fullName: "donate-fullName", email: "donate-email",
  phone: "donate-phone", location: "donate-location", eligibility: "donate-eligibility",
};

// The date someone who last gave on `iso` ("YYYY-MM-DD") may give again: 3 months later,
// matching the eligibility rule shown in step 4. Null when that date has already passed.
const nextEligibleDate = (iso) => {
  if (!iso) return null;
  const [y, m, d] = iso.split("-").map(Number);
  const next = new Date(y, m - 1 + 3, d);
  return next > new Date() ? next : null;
};

const DonateBlood = () => {
  const isDark = useTheme().palette.mode === "dark";
  const border = isDark ? "#334155" : C.border;
  const softTile = isDark ? "rgba(201,29,50,0.16)" : C.soft;
  const { t } = useI18n();

  const [bloodType, setBloodType] = useState("");
  const [formData, setFormData] = useState({
    fullName: "", email: "", phone: "", location: "", lastDonation: "", notes: "", available: true,
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(""); // server / network problems only
  const [errors, setErrors] = useState({}); // per-field validation messages
  const bloodTypeRefs = useRef([]);
  const [eligibilityAck, setEligibilityAck] = useState(false);
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState(null);
  const [photoError, setPhotoError] = useState("");
  const photoInputRef = useRef(null);
  const router = useRouter();
  const { user, isAuth } = useUserAuth();

  // Signed in: start from the account's details and register under its email, so the
  // registration is linked to the account and shows up in the profile's history.
  useEffect(() => {
    if (!isAuth || !user?.email) return;
    setFormData((prev) => ({
      ...prev,
      fullName: prev.fullName || user.fullName || "",
      email: user.email,
      phone: prev.phone || user.phone || "",
    }));
    if (user.bloodType) setBloodType((prev) => prev || user.bloodType);
  }, [isAuth, user?.email, user?.fullName, user?.phone, user?.bloodType]);

  const clearError = (name) => {
    setErrors((prev) => (prev[name] ? { ...prev, [name]: undefined } : prev));
    setError("");
  };

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData((prev) => ({ ...prev, [name]: type === "checkbox" ? checked : value }));
    clearError(name);
  };

  const pickBloodType = (bt) => { setBloodType(bt); clearError("bloodType"); };

  const handlePhotoChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setPhotoError(t("donate.errors.photoType"));
      e.target.value = "";
      return;
    }
    if (file.size > MAX_PHOTO_SIZE) {
      setPhotoError(t("donate.errors.photoSize", { mb: PHOTO_MB }));
      e.target.value = "";
      return;
    }
    setPhotoError("");
    setPhotoFile(file);
    setPhotoPreview(URL.createObjectURL(file));
  };

  // Revoke the previous object URL whenever it's replaced or the component unmounts,
  // otherwise each selected photo leaks its blob until the tab is closed.
  useEffect(() => {
    return () => {
      if (photoPreview) URL.revokeObjectURL(photoPreview);
    };
  }, [photoPreview]);

  const handleRemovePhoto = () => {
    setPhotoFile(null);
    setPhotoPreview(null);
    setPhotoError("");
    if (photoInputRef.current) photoInputRef.current.value = "";
  };

  // One message per field, so each problem shows next to the field it's about.
  const checkField = (name) => {
    switch (name) {
      case "bloodType": return bloodType ? "" : t("donate.errors.bloodType");
      case "fullName": return formData.fullName.trim() ? "" : t("donate.errors.fullName");
      case "email": return /\S+@\S+\.\S+/.test(formData.email.trim()) ? "" : t("donate.errors.email");
      case "phone":
        if (!formData.phone.trim()) return t("donate.errors.phone");
        return PHONE_RE.test(formData.phone.replace(/[\s-]/g, "")) ? "" : t("donate.errors.phoneFormat");
      case "location": return formData.location.trim() ? "" : t("donate.errors.location");
      case "eligibility": return eligibilityAck ? "" : t("donate.errors.eligibility");
      default: return "";
    }
  };

  // Format checks on leaving a field, but only once something was typed — an empty field
  // isn't flagged until the visitor tries to submit.
  const handleBlur = (e) => {
    const { name, value } = e.target;
    if (!value.trim()) return;
    const message = checkField(name);
    if (message) setErrors((prev) => ({ ...prev, [name]: message }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const found = {};
    for (const name of FIELD_ORDER) {
      const message = checkField(name);
      if (message) found[name] = message;
    }
    setErrors(found);
    const first = FIELD_ORDER.find((name) => found[name]);
    if (first) {
      const el = document.getElementById(FOCUS_ID[first]);
      el?.scrollIntoView?.({ behavior: "smooth", block: "center" });
      el?.focus?.({ preventScroll: true });
      return;
    }
    setError("");
    try {
      setLoading(true);
      const response = await fetch(`${API_BASE}/api/donors`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...formData, phone: formData.phone.replace(/[\s-]/g, ""), bloodType }),
      });
      if (!response.ok) {
        // The server's own messages are English; show ours in the visitor's language.
        setError(t(response.status === 409 ? "donate.errors.duplicate" : "donate.errors.failed"));
        return;
      }
      const savedDonor = await response.json();
      if (photoFile && savedDonor._id) {
        const photoPayload = new FormData();
        photoPayload.append("photo", photoFile);
        await fetch(`${API_BASE}/api/donors/${savedDonor._id}/photo`, {
          method: "POST",
          headers: { Authorization: `Bearer ${savedDonor.photoUploadToken}` },
          body: photoPayload,
        });
      }
      router.push("/donate/thank-you");
    } catch {
      setError(t("donate.errors.server"));
    } finally {
      setLoading(false);
    }
  };

  // Progress through the required sections (history is optional), shown above the submit button.
  const required = [
    !!bloodType,
    !!(formData.fullName.trim() && formData.email.trim() && formData.phone.trim() && formData.location.trim()),
    eligibilityAck,
  ];
  const done = required.filter(Boolean).length;
  const nextEligible = nextEligibleDate(formData.lastDonation);

  const cardSx = {
    bgcolor: "background.paper", borderRadius: "16px", p: { xs: 2, sm: 2.5 },
    border: `1px solid ${border}`,
    boxShadow: isDark ? "none" : "0 1px 2px rgba(15,23,42,0.04), 0 8px 24px rgba(15,23,42,0.04)",
  };
  // "Step n" until the section is filled in, then a green "Done" tick.
  const stepBadge = (n, complete = false) => (
    <Box component="span" sx={{
      ml: 1, px: 1, py: 0.25, borderRadius: "999px", fontSize: "0.72rem", fontWeight: 700,
      display: "inline-flex", alignItems: "center", gap: 0.4, verticalAlign: "middle",
      color: complete ? C.ok : C.primary,
      bgcolor: complete ? (isDark ? "rgba(21,128,61,0.18)" : C.okSoft) : softTile,
      transition: "all 0.2s ease",
    }}>
      {complete && <CheckCircleIcon aria-hidden="true" sx={{ fontSize: 14 }} />}
      {complete ? t("donate.done") : t("donate.step", { n })}
    </Box>
  );
  const inlineError = (message, id) => message ? (
    <Typography id={id} role="alert" sx={{ mt: 1.25, fontSize: "0.84rem", color: "error.main", display: "flex", alignItems: "flex-start", gap: 0.75 }}>
      <ErrorOutlineIcon aria-hidden="true" sx={{ fontSize: 18, mt: "1px" }} />{message}
    </Typography>
  ) : null;
  const tabbableType = Math.max(0, BLOOD_TYPES.indexOf(bloodType));

  return (
    <Box sx={{ bgcolor: isDark ? "#0B1220" : C.bg, pb: { xs: 6, md: 8 } }}>

      {/* ── Hero ─────────────────────────────────────────────────────────── */}
      <Box sx={{
        position: "relative", overflow: "hidden",
        background: isDark
          ? "linear-gradient(100deg, #0F2038 0%, #13294A 60%, #17263D 100%)"
          : "linear-gradient(100deg, #FFFFFF 0%, #F6F8FC 55%, #EEF2F7 100%)",
      }}>
        <Box aria-hidden="true" component="svg" viewBox="0 0 1440 60" preserveAspectRatio="none"
          sx={{ position: "absolute", left: 0, right: 0, bottom: -1, width: "100%", height: 36, display: "block" }}>
          <path d="M0 40 C 360 0, 720 70, 1080 30 S 1440 20, 1440 20 V60 H0Z" fill={isDark ? "#0B1220" : C.bg} />
        </Box>

        <Container maxWidth={false} sx={{
          maxWidth: 1440, position: "relative", pt: { xs: 4, md: 5 }, pb: { xs: 6, md: 7 },
          display: "flex", alignItems: "center", gap: 6,
        }}>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Box sx={{
              display: "inline-flex", alignItems: "center", gap: 0.75, px: 1.5, py: 0.5, mb: 2, borderRadius: "999px",
              bgcolor: isDark ? "rgba(201,29,50,0.18)" : "#fff", color: C.primary, fontWeight: 700, fontSize: "0.8rem",
              boxShadow: isDark ? "none" : "0 2px 10px rgba(201,29,50,0.10)",
            }}>
              <FavoriteIcon sx={{ fontSize: 16 }} aria-hidden="true" /> {t("donate.badge")}
            </Box>
            <Typography component="h1" sx={{
              fontWeight: 800, fontSize: { xs: "2rem", sm: "2.5rem", md: "3rem" }, letterSpacing: "-0.03em", lineHeight: 1.08,
            }}>
              {t("donate.title")}<br />
              <Box component="span" sx={{ color: C.primary }}>{t("donate.titleAccent")}</Box>
            </Typography>
            <Typography sx={{ color: "text.secondary", mt: 1.5, fontSize: { xs: "1rem", md: "1.1rem" }, maxWidth: 560, lineHeight: 1.65 }}>
              {t("donate.lead")}
            </Typography>

            <Box component="ul" sx={{ listStyle: "none", p: 0, m: 0, mt: 3, display: "flex", flexWrap: "wrap", gap: { xs: 1.5, sm: 2, md: 0 } }}>
              {HERO_POINTS.map(({ icon, key }, i) => (
                <Box component="li" key={key} sx={{
                  display: "flex", alignItems: "center", gap: 1.25, pr: { md: 4 }, mr: { md: 4 },
                  borderRight: { md: i < HERO_POINTS.length - 1 ? `1px solid ${isDark ? "rgba(255,255,255,0.08)" : "rgba(201,29,50,0.14)"}` : "none" },
                }}>
                  <Box aria-hidden="true" sx={{
                    width: 42, height: 42, borderRadius: "50%", flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center",
                    bgcolor: isDark ? "rgba(201,29,50,0.18)" : "#FFF1F2", color: C.primary, "& svg": { fontSize: 22 },
                  }}>
                    {icon}
                  </Box>
                  <Box>
                    <Typography sx={{ fontWeight: 700, fontSize: "0.9rem", lineHeight: 1.25 }}>{t(`donate.points.${key}.title`)}</Typography>
                    <Typography sx={{ color: "text.secondary", fontSize: "0.8rem" }}>{t(`donate.points.${key}.text`)}</Typography>
                  </Box>
                </Box>
              ))}
            </Box>
          </Box>

          {/* Photo (decorative) */}
          <Box aria-hidden="true" sx={{ display: { xs: "none", md: "block" }, position: "relative", flexShrink: 0, width: { md: 340, lg: 420 } }}>
            <Box sx={{
              position: "relative", borderRadius: "24px", overflow: "hidden", aspectRatio: "4 / 3",
              boxShadow: "0 20px 50px rgba(16,37,65,0.25)",
            }}>
              <Image src={HERO_IMG} alt="" fill sizes="420px" style={{ objectFit: "cover" }} priority />
              <Box sx={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, transparent 50%, rgba(0,0,0,0.45) 100%)" }} />
            </Box>
            <Box sx={{
              position: "absolute", left: -28, bottom: 24, display: "flex", alignItems: "center", gap: 1.25,
              px: 2, py: 1.25, borderRadius: "14px", bgcolor: "background.paper",
              boxShadow: "0 10px 30px rgba(15,23,42,0.15)",
            }}>
              <Box sx={{ width: 40, height: 40, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", bgcolor: C.primary, color: "#fff" }}>
                <WaterDropIcon sx={{ fontSize: 22 }} />
              </Box>
              <Box>
                <Typography sx={{ fontWeight: 800, fontSize: "1.1rem", lineHeight: 1.1 }}>{t("donate.photoCard.title")}</Typography>
                <Typography sx={{ color: "text.secondary", fontSize: "0.8rem" }}>{t("donate.photoCard.text")}</Typography>
              </Box>
            </Box>
          </Box>
        </Container>
      </Box>

      {/* ── Form + sidebar ───────────────────────────────────────────────── */}
      <Container maxWidth={false} sx={{ maxWidth: 1440, mt: { xs: 1, md: 2 } }}>
        <Box sx={{
          display: "grid", gridTemplateColumns: { xs: "1fr", lg: "minmax(0, 1fr) 380px" },
          gap: { xs: 2.5, md: 3 }, alignItems: "start",
        }}>

          <Box component="form" onSubmit={handleSubmit} noValidate autoComplete="off"
            sx={{ display: "flex", flexDirection: "column", gap: 2.5 }}>

            {/* 1. Blood type */}
            <Panel icon={<BloodtypeIcon />} title={<>{t("donate.bloodType.title")}{stepBadge(1, required[0])}</>} subtitle={t("donate.bloodType.subtitle")}>
              <Box role="radiogroup" aria-label={t("donate.bloodType.label")} aria-required="true"
                aria-invalid={!!errors.bloodType} aria-describedby={errors.bloodType ? "donate-bloodType-error" : undefined} sx={{
                display: "grid", gridTemplateColumns: { xs: "repeat(4, 1fr)", md: "repeat(8, 1fr)" }, gap: 1.25,
              }}>
                {BLOOD_TYPES.map((bt, i) => {
                  const selected = bloodType === bt;
                  return (
                    <Box key={bt} component="button" type="button" role="radio" aria-checked={selected}
                      id={i === tabbableType ? FOCUS_ID.bloodType : undefined}
                      ref={(el) => { bloodTypeRefs.current[i] = el; }}
                      tabIndex={i === tabbableType ? 0 : -1}
                      onClick={() => pickBloodType(bt)}
                      onKeyDown={(e) => radioKeyDown(e, i, BLOOD_TYPES.map((_, n) => ({ el: bloodTypeRefs.current[n] })),
                        (n) => pickBloodType(BLOOD_TYPES[n]), 4)}
                      sx={{
                        position: "relative", py: { xs: 1.5, sm: 2 }, borderRadius: "12px", cursor: "pointer",
                        font: "inherit", fontWeight: 800, fontSize: { xs: "1.05rem", sm: "1.2rem" },
                        display: "flex", flexDirection: "column", alignItems: "center", gap: 0.5,
                        border: `1.5px solid ${selected ? C.primary : errors.bloodType ? C.primary : border}`,
                        bgcolor: selected ? C.primary : "background.paper",
                        color: selected ? "#fff" : "text.primary",
                        boxShadow: selected ? `0 6px 18px ${C.ring}` : "none",
                        transition: "all 0.15s ease",
                        "&:hover": { borderColor: C.primary, bgcolor: selected ? C.primary : softTile, transform: selected ? "none" : "translateY(-1px)" },
                        "&:active": { transform: "scale(0.97)" },
                        "&:focus-visible": { outline: `3px solid ${C.ring}`, outlineOffset: 2 },
                      }}>
                      <WaterDropIcon aria-hidden="true" sx={{ fontSize: 20, color: selected ? "#fff" : C.primary }} />
                      {bt}
                    </Box>
                  );
                })}
              </Box>
              <Typography aria-live="polite" sx={{ mt: 1.75, fontSize: "0.86rem", color: bloodType ? "text.primary" : "text.secondary", display: "flex", alignItems: "center", gap: 0.75 }}>
                {bloodType
                  ? <><CheckCircleIcon sx={{ fontSize: 18, color: C.ok }} aria-hidden="true" /><span><b>{bloodType}:</b> {t(`donate.bloodType.compat.${bloodType}`)}</span></>
                  : t("donate.bloodType.unsure")}
              </Typography>
              {inlineError(errors.bloodType, "donate-bloodType-error")}
            </Panel>

            {/* 2. Personal details */}
            <Panel icon={<PersonOutlineIcon />} title={<>{t("donate.details.title")}{stepBadge(2, required[1])}</>} subtitle={t("donate.details.subtitle")}>
              <Box sx={{ display: "flex", alignItems: "center", gap: 2, mb: 2.5, p: 1.5, borderRadius: "12px", border: `1px dashed ${isDark ? "#334155" : "#CBD5E1"}` }}>
                <Avatar src={photoPreview || undefined} sx={{ width: 56, height: 56, bgcolor: softTile, color: C.primary }}>
                  <AddAPhotoIcon sx={{ fontSize: 24 }} />
                </Avatar>
                <input ref={photoInputRef} type="file" accept="image/*" hidden onChange={handlePhotoChange} />
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography sx={{ fontWeight: 600, fontSize: "0.92rem" }}>{t("donate.details.photo")} <Box component="span" sx={{ color: "text.secondary", fontWeight: 400 }}>{t("donate.details.optional")}</Box></Typography>
                  <Typography sx={{ color: photoError ? "error.main" : "text.secondary", fontSize: "0.8rem" }}>
                    {photoError || t("donate.details.photoHint", { mb: PHOTO_MB })}
                  </Typography>
                </Box>
                {photoPreview ? (
                  <Button size="small" color="error" startIcon={<DeleteOutlineIcon />} onClick={handleRemovePhoto} sx={{ textTransform: "none", fontWeight: 600 }}>
                    {t("donate.details.remove")}
                  </Button>
                ) : (
                  <Button size="small" variant="outlined" onClick={() => photoInputRef.current?.click()}
                    sx={{ textTransform: "none", fontWeight: 600, color: C.primary, borderColor: border, borderRadius: "8px", "&:hover": { borderColor: C.primary, bgcolor: C.softer } }}>
                    {t("donate.details.upload")}
                  </Button>
                )}
              </Box>

              <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 2 }}>
                <TextField fullWidth id={FOCUS_ID.fullName} label={t("donate.details.fullName")} name="fullName" value={formData.fullName}
                  onChange={handleChange} required placeholder={t("donate.details.fullNamePlaceholder")} autoComplete="name"
                  error={!!errors.fullName} helperText={errors.fullName}
                  sx={{ ...fieldSx, gridColumn: "1 / -1" }} />
                <TextField fullWidth id={FOCUS_ID.email} label={t("donate.details.email")} name="email" value={formData.email}
                  onChange={handleChange} onBlur={handleBlur} type="email" required placeholder="you@example.com" autoComplete="email" sx={fieldSx}
                  slotProps={{ input: { readOnly: isAuth } }}
                  error={!!errors.email}
                  helperText={errors.email || (isAuth ? t("donate.details.emailLinked") : undefined)} />
                <TextField fullWidth id={FOCUS_ID.phone} label={t("donate.details.phone")} name="phone" value={formData.phone}
                  onChange={handleChange} onBlur={handleBlur} type="tel" required placeholder="012 345 678" autoComplete="tel"
                  slotProps={{ htmlInput: { inputMode: "tel" } }}
                  error={!!errors.phone} helperText={errors.phone} sx={fieldSx} />
                <TextField fullWidth id={FOCUS_ID.location} label={t("donate.details.location")} name="location" value={formData.location}
                  onChange={handleChange} required placeholder={t("donate.details.locationPlaceholder")} autoComplete="address-level2"
                  error={!!errors.location} helperText={errors.location}
                  slotProps={{ input: { startAdornment: <PlaceOutlinedIcon aria-hidden="true" sx={{ color: "text.secondary", fontSize: 20, mr: 1 }} /> } }}
                  sx={{ ...fieldSx, gridColumn: "1 / -1" }} />
              </Box>
            </Panel>

            {/* 3. Donation history */}
            <Panel icon={<HistoryIcon />} title={<>{t("donate.history.title")}{stepBadge(3, !!formData.lastDonation)}</>} subtitle={t("donate.history.subtitle")}>
              <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 2 }}>
                <TextField fullWidth label={t("donate.history.lastDonation")} name="lastDonation" type="date"
                  value={formData.lastDonation} onChange={handleChange}
                  InputLabelProps={{ shrink: true }}
                  inputProps={{ max: localToday() }}
                  helperText={t("donate.history.lastDonationHint")} sx={fieldSx} />
                <Box sx={{
                  display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1.5,
                  px: 2, py: 1, borderRadius: "10px", alignSelf: "start", minHeight: 56,
                  border: `1px solid ${formData.available ? (isDark ? "rgba(21,128,61,0.4)" : "#BBF7D0") : border}`,
                  bgcolor: formData.available ? (isDark ? "rgba(21,128,61,0.12)" : "#F0FDF4") : "transparent",
                }}>
                  <Box>
                    <Typography sx={{ fontWeight: 600, fontSize: "0.92rem" }}>{t("donate.history.available")}</Typography>
                    <Typography sx={{ color: "text.secondary", fontSize: "0.8rem" }}>{t("donate.history.availableHint")}</Typography>
                  </Box>
                  <Switch checked={formData.available} onChange={handleChange} name="available" color="success"
                    inputProps={{ "aria-label": t("donate.history.available") }} />
                </Box>
                {nextEligible && (
                  <Alert severity="info" icon={<InfoOutlinedIcon fontSize="inherit" />} sx={{ gridColumn: "1 / -1", borderRadius: "10px", py: 0.25 }}>
                    {t("donate.history.tooSoon", { date: formatDate(nextEligible) })}
                  </Alert>
                )}
                <TextField fullWidth label={t("donate.history.notes")} name="notes" value={formData.notes}
                  onChange={handleChange} multiline minRows={3}
                  placeholder={t("donate.history.notesPlaceholder")}
                  sx={{ ...fieldSx, gridColumn: "1 / -1" }} />
              </Box>
            </Panel>

            {/* 4. Eligibility + submit */}
            <Panel icon={<FactCheckOutlinedIcon />} title={<>{t("donate.eligibility.title")}{stepBadge(4, required[2])}</>} subtitle={t("donate.eligibility.subtitle")}>
              <Box component="ul" sx={{
                listStyle: "none", m: 0, p: 0, display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 1.25,
              }}>
                {ELIGIBILITY.map((key) => (
                  <Box component="li" key={key} sx={{ display: "flex", alignItems: "flex-start", gap: 1, fontSize: "0.9rem", lineHeight: 1.45 }}>
                    <CheckCircleIcon aria-hidden="true" sx={{ color: C.primary, fontSize: 19, flexShrink: 0, mt: "1px" }} />{t(`donate.eligibility.${key}`)}
                  </Box>
                ))}
              </Box>

              <FormControlLabel
                control={<Checkbox checked={eligibilityAck} onChange={(e) => { setEligibilityAck(e.target.checked); clearError("eligibility"); }}
                  slotProps={{ input: { id: FOCUS_ID.eligibility, "aria-invalid": !!errors.eligibility, "aria-describedby": errors.eligibility ? "donate-eligibility-error" : undefined } }}
                  sx={{ color: C.primary, "&.Mui-checked": { color: C.primary } }} />}
                label={<Typography sx={{ fontWeight: 600, fontSize: "0.92rem" }}>{t("donate.eligibility.confirm")}</Typography>}
                sx={{
                  mt: 2, mx: 0, width: "100%", pr: 2, py: 0.5, borderRadius: "10px",
                  border: `1px solid ${eligibilityAck || errors.eligibility ? C.primary : border}`,
                  bgcolor: eligibilityAck ? (isDark ? "rgba(201,29,50,0.12)" : C.softer) : "transparent",
                  transition: "all 0.15s ease",
                }}
              />
              {inlineError(errors.eligibility, "donate-eligibility-error")}

              {error && (
                <Alert severity="error" sx={{ mt: 2.5, borderRadius: "10px" }} onClose={() => setError("")}>
                  {error}
                </Alert>
              )}

              <Box sx={{ mt: 2.5, pt: 2.5, borderTop: `1px solid ${border}`, display: "flex", flexDirection: { xs: "column", sm: "row" }, alignItems: { sm: "center" }, gap: 2 }}>
                <Box sx={{ flex: 1 }}>
                  <Typography sx={{ fontWeight: 700, fontSize: "0.9rem" }}>{t("donate.progress", { done, total: required.length })}</Typography>
                  <Box sx={{ mt: 0.75, height: 6, borderRadius: 3, bgcolor: isDark ? "#334155" : "#F1F5F9", overflow: "hidden", maxWidth: 260 }}>
                    <Box sx={{ height: "100%", width: `${(done / required.length) * 100}%`, bgcolor: C.primary, transition: "width 0.3s ease" }} />
                  </Box>
                </Box>
                <Button variant="contained" size="large" type="submit" disabled={loading}
                  endIcon={loading ? <CircularProgress size={18} color="inherit" /> : <ArrowForwardIcon />}
                  sx={{
                    px: 4, py: 1.4, fontWeight: 700, fontSize: "1rem", borderRadius: "12px", textTransform: "none",
                    bgcolor: C.primary, boxShadow: `0 8px 20px ${C.ring}`,
                    "&:hover": { bgcolor: C.dark, boxShadow: `0 10px 26px ${C.ring}` },
                  }}>
                  {t(loading ? "donate.submitting" : "donate.submit")}
                </Button>
              </Box>
              <Typography sx={{ mt: 1.5, color: "text.secondary", fontSize: "0.78rem", display: "flex", alignItems: "center", gap: 0.5, justifyContent: { sm: "flex-end" } }}>
                <LockOutlinedIcon sx={{ fontSize: 14 }} aria-hidden="true" />
                {t("donate.privacy")}
              </Typography>
            </Panel>
          </Box>

          {/* ── Sidebar ──────────────────────────────────────────────────── */}
          <Box sx={{ display: "flex", flexDirection: "column", gap: 2.5, position: { lg: "sticky" }, top: { lg: 88 } }}>

            {/* Live donor card preview */}
            <Box component="section" aria-labelledby="donor-card-title" sx={{
              position: "relative", overflow: "hidden", borderRadius: "16px", p: 2.5, color: "#fff",
              background: `linear-gradient(135deg, ${C.primary} 0%, ${C.dark} 100%)`,
              boxShadow: `0 14px 34px ${C.ring}`,
            }}>
              <WaterDropIcon aria-hidden="true" sx={{ position: "absolute", right: -30, top: -20, fontSize: 180, opacity: 0.1 }} />
              <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 2, position: "relative" }}>
                <BadgeOutlinedIcon sx={{ fontSize: 20 }} aria-hidden="true" />
                <Typography component="h2" id="donor-card-title" sx={{ fontWeight: 700, fontSize: "0.85rem", letterSpacing: "0.08em", textTransform: "uppercase", opacity: 0.9 }}>
                  {t("donate.card.title")}
                </Typography>
              </Box>
              <Box sx={{ display: "flex", alignItems: "center", gap: 2, position: "relative" }}>
                <Avatar src={photoPreview || undefined} sx={{ width: 60, height: 60, bgcolor: "rgba(255,255,255,0.18)", border: "2px solid rgba(255,255,255,0.5)", fontWeight: 700 }}>
                  {formData.fullName.trim() ? formData.fullName.trim()[0].toUpperCase() : <PersonOutlineIcon />}
                </Avatar>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography sx={{ fontWeight: 800, fontSize: "1.15rem", lineHeight: 1.25, overflowWrap: "anywhere", opacity: formData.fullName.trim() ? 1 : 0.6 }}>
                    {formData.fullName.trim() || t("donate.card.name")}
                  </Typography>
                  <Typography sx={{ fontSize: "0.84rem", opacity: 0.85, display: "flex", alignItems: "center", gap: 0.4 }}>
                    <PlaceOutlinedIcon sx={{ fontSize: 15 }} aria-hidden="true" />{formData.location.trim() || t("donate.card.city")}
                  </Typography>
                </Box>
                <Box sx={{
                  width: 64, height: 64, borderRadius: "14px", flexShrink: 0, bgcolor: "#fff", color: C.primary,
                  display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 900, fontSize: bloodType.length > 2 ? "1.35rem" : "1.6rem",
                }}>
                  {bloodType || "?"}
                </Box>
              </Box>
              <Box sx={{ mt: 2, pt: 1.5, borderTop: "1px solid rgba(255,255,255,0.2)", display: "flex", alignItems: "center", gap: 1, position: "relative", fontSize: "0.84rem" }}>
                <Box component="span" sx={{ width: 8, height: 8, borderRadius: "50%", bgcolor: formData.available ? "#4ADE80" : "rgba(255,255,255,0.5)" }} />
                {t(formData.available ? "donate.card.available" : "donate.card.unavailable")}
              </Box>
            </Box>

            {/* What happens next */}
            <Box component="section" aria-labelledby="next-steps-title" sx={cardSx}>
              <Box sx={{ display: "flex", alignItems: "center", gap: 1.25, mb: 2 }}>
                <Box aria-hidden="true" sx={{ width: 36, height: 36, borderRadius: "10px", display: "flex", alignItems: "center", justifyContent: "center", color: C.primary, bgcolor: softTile, "& svg": { fontSize: 20 } }}>
                  <FormatListNumberedIcon />
                </Box>
                <Typography component="h2" id="next-steps-title" sx={{ fontWeight: 800, fontSize: "1.1rem" }}>{t("donate.next.title")}</Typography>
              </Box>
              <Box component="ol" sx={{ listStyle: "none", m: 0, p: 0 }}>
                {PROCESS_STEPS.map((step, i) => (
                  <Box component="li" key={step} sx={{ display: "flex", gap: 1.75 }}>
                    <Box sx={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
                      <Box sx={{
                        width: 28, height: 28, borderRadius: "50%", flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center",
                        fontWeight: 700, fontSize: "0.82rem",
                        bgcolor: i === 0 ? C.primary : softTile, color: i === 0 ? "#fff" : C.primary,
                      }}>{i + 1}</Box>
                      {i < PROCESS_STEPS.length - 1 && <Box sx={{ width: 2, flexGrow: 1, minHeight: 18, bgcolor: border, my: 0.5 }} />}
                    </Box>
                    <Box sx={{ pb: i < PROCESS_STEPS.length - 1 ? 2 : 0 }}>
                      <Typography sx={{ fontWeight: 700, fontSize: "0.92rem", lineHeight: 1.3 }}>{t(`donate.next.${step}.title`)}</Typography>
                      <Typography sx={{ color: "text.secondary", fontSize: "0.82rem" }}>{t(`donate.next.${step}.text`)}</Typography>
                    </Box>
                  </Box>
                ))}
              </Box>
            </Box>

            <NeedHelp />
          </Box>
        </Box>
      </Container>
    </Box>
  );
};

export default DonateBlood;
