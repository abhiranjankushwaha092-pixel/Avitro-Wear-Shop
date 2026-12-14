import React, { useState } from 'react';
import { Check, Lock, Upload, FileText, ShieldCheck } from 'lucide-react';
import type { CustomPrintRequest, Language, StoreConfig } from '../types/avitro';
import { authFetch } from '../lib/firebase';
import { submitCustomPrintRequest } from '../lib/storeService';
import { encryptForPeer, type StoredKeyRecord } from '../lib/e2ee';
import { GarmentVisual } from './GarmentVisual';

interface CustomPrintingPageProps {
  lang: Language;
  config: StoreConfig;
  isSignedIn: boolean;
  userEmail: string;
  userName: string;
  e2eeKeyRecord: StoredKeyRecord | null;
  maxUploadMb: number;
  onRequireSignIn: () => void;
  onSubmitted: () => void;
}

const GARMENT_TYPES: CustomPrintRequest['garmentType'][] = [
  'Basic T-shirt',
  'Oversized T-shirt',
  'Hoodie',
  'Jersey',
];
const PRINT_POSITIONS = ['Front', 'Back', 'Left Sleeve', 'Right Sleeve'];
const SIZES = ['S', 'M', 'L', 'XL', 'XXL'];
const COLORS = ['Black', 'White', 'Charcoal', 'Olive', 'Navy'];

export function CustomPrintingPage({
  config,
  isSignedIn,
  userEmail,
  userName,
  e2eeKeyRecord,
  maxUploadMb,
  onRequireSignIn,
  onSubmitted,
}: CustomPrintingPageProps) {
  const [garmentType, setGarmentType] = useState<CustomPrintRequest['garmentType']>('Oversized T-shirt');
  const [size, setSize] = useState('L');
  const [color, setColor] = useState('Black');
  const [quantity, setQuantity] = useState(10);
  const [positions, setPositions] = useState<string[]>(['Front']);
  const [instructions, setInstructions] = useState('');
  const [encryptBrief, setEncryptBrief] = useState(true);

  const [customerName, setCustomerName] = useState(userName || '');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState(userEmail || '');
  const [deliveryAddress, setDeliveryAddress] = useState('');

  const [uploadedFile, setUploadedFile] = useState<{
    url: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
  } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [submittedId, setSubmittedId] = useState<string | null>(null);

  React.useEffect(() => {
    if (userEmail && !customerEmail) setCustomerEmail(userEmail);
    if (userName && !customerName) setCustomerName(userName);
  }, [userEmail, userName, customerEmail, customerName]);

  const togglePosition = (pos: string) => {
    setPositions((prev) =>
      prev.includes(pos) ? (prev.length > 1 ? prev.filter((p) => p !== pos) : prev) : [...prev, pos],
    );
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    if (!isSignedIn) {
      onRequireSignIn();
      return;
    }

    if (file.size > maxUploadMb * 1024 * 1024) {
      setError(`File exceeds the ${maxUploadMb} MB upload limit.`);
      return;
    }

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('artwork', file);
      const resp = await authFetch('/api/uploads/custom-design', {
        method: 'POST',
        body: formData,
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Artwork upload failed.');
      }
      setUploadedFile(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload artwork.');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!isSignedIn) {
      onRequireSignIn();
      return;
    }
    if (!uploadedFile) {
      setError('Please upload your custom design artwork (PNG, JPG, or PDF) before submitting.');
      return;
    }

    setSubmitting(true);
    try {
      let encryptedInstructions = '';
      let plainInstructions = instructions;

      if (encryptBrief && instructions.trim() && e2eeKeyRecord && config.adminE2eePubKeyJwk) {
        const adminPub = JSON.parse(config.adminE2eePubKeyJwk) as JsonWebKey;
        const envelope = await encryptForPeer(e2eeKeyRecord, adminPub, instructions.trim(), 'avitro-custom-brief');
        encryptedInstructions = JSON.stringify(envelope);
        plainInstructions = '[End-to-End Encrypted Brief — Visible to Customer & AVITRO Admin Keys]';
      }

      const id = await submitCustomPrintRequest({
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        customerEmail: customerEmail.trim(),
        garmentType,
        size,
        color,
        quantity,
        printPositions: positions,
        artworkUrl: uploadedFile.url,
        artworkFileName: uploadedFile.fileName,
        artworkMimeType: uploadedFile.mimeType,
        artworkSizeBytes: uploadedFile.sizeBytes,
        instructions: plainInstructions,
        encryptedInstructions,
        deliveryAddress: deliveryAddress.trim(),
      });

      setSubmittedId(id);
      onSubmitted();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit quotation request.');
    } finally {
      setSubmitting(false);
    }
  };

  if (submittedId) {
    return (
      <section className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="border border-zinc-200 bg-white p-8 space-y-5">
          <div className="w-10 h-10 bg-lime-400 text-zinc-950 flex items-center justify-center">
            <Check className="w-5 h-5" />
          </div>
          <h1 className="font-display text-3xl font-bold uppercase tracking-tight">
            Custom Print Request Sent!
          </h1>
          <p className="text-sm text-zinc-700 leading-relaxed">
            Your Request ID is <span className="font-mono-num font-semibold text-zinc-950">{submittedId}</span>. Our Hetauda team will check your design and send the exact price in your Account page for you to confirm.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              onClick={() => setSubmittedId(null)}
              className="px-5 py-2.5 bg-zinc-950 text-white text-sm font-semibold hover:bg-zinc-800"
            >
              Send Another Design
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-10">
      <div className="border-b border-zinc-200 pb-6 flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-zinc-500">Hetauda Print Shop · PNG, JPG, or PDF up to {maxUploadMb} MB</p>
          <h1 className="font-display text-4xl font-bold uppercase tracking-tight mt-1">Print Your Design</h1>
        </div>
        <p className="text-sm text-zinc-600 max-w-md">
          Send your design and quantity below. We will review it and send you a clear final price before you pay.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        {/* Live Garment & Print Spec Preview */}
        <div className="lg:col-span-5 lg:sticky lg:top-24 border border-zinc-200 bg-zinc-50 p-6 space-y-5">
          <div className="aspect-[4/3] border border-zinc-200 bg-white overflow-hidden">
            <GarmentVisual
              name={`Custom ${garmentType}`}
              categoryName={garmentType}
              color={color}
              isPlaceholder={false}
            />
          </div>
          <div className="space-y-2 text-xs text-zinc-600 border-t border-zinc-200 pt-4">
            <div className="flex justify-between">
              <span>Garment</span>
              <span className="font-semibold text-zinc-950">{garmentType}</span>
            </div>
            <div className="flex justify-between">
              <span>Color / Size</span>
              <span className="font-semibold text-zinc-950">{color} · {size}</span>
            </div>
            <div className="flex justify-between">
              <span>Quantity</span>
              <span className="font-mono-num font-semibold text-zinc-950">{quantity} pcs</span>
            </div>
            <div className="flex justify-between">
              <span>Print Positions</span>
              <span className="font-semibold text-zinc-950">{positions.join(', ')}</span>
            </div>
            <div className="flex justify-between">
              <span>Quotation Status</span>
              <span className="font-semibold text-zinc-950">Pending Admin Review</span>
            </div>
          </div>
        </div>

        {/* Custom Printing Form */}
        <form onSubmit={handleSubmit} className="lg:col-span-7 space-y-6 border border-zinc-200 p-6 sm:p-8 bg-white">
          <div className="space-y-2">
            <label className="block text-xs font-semibold uppercase tracking-wide text-zinc-700">
              1. Select Garment Type
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {GARMENT_TYPES.map((gt) => (
                <button
                  key={gt}
                  type="button"
                  onClick={() => setGarmentType(gt)}
                  className={`py-2.5 px-3 text-xs font-semibold border transition-colors ${
                    garmentType === gt
                      ? 'bg-zinc-950 text-white border-zinc-950'
                      : 'bg-white text-zinc-800 border-zinc-300 hover:border-zinc-950'
                  }`}
                >
                  {gt}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-zinc-700 mb-1">2. Size</label>
              <select
                value={size}
                onChange={(e) => setSize(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-zinc-300 bg-white"
              >
                {SIZES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-zinc-700 mb-1">Color</label>
              <select
                value={color}
                onChange={(e) => setColor(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-zinc-300 bg-white"
              >
                {COLORS.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-zinc-700 mb-1">3. Quantity</label>
              <input
                type="number"
                min={1}
                max={10000}
                required
                value={quantity}
                onChange={(e) => setQuantity(Math.max(1, Number(e.target.value)))}
                className="w-full px-3 py-2 text-sm border border-zinc-300 font-mono-num"
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-semibold uppercase tracking-wide text-zinc-700">
              4. Upload Your Design (PNG, JPG, PDF · Max {maxUploadMb} MB)
            </label>
            <label className="flex flex-col items-center justify-center border border-dashed border-zinc-400 bg-zinc-50 p-6 cursor-pointer hover:border-zinc-950 transition-colors">
              <Upload className="w-6 h-6 text-zinc-500 mb-2" />
              <span className="text-sm font-medium text-zinc-900">
                {uploading ? 'Uploading your file...' : uploadedFile ? uploadedFile.fileName : 'Tap to choose your logo or photo'}
              </span>
              <span className="text-xs text-zinc-500 mt-1">
                PNG, JPG, or PDF file (max {maxUploadMb} MB)
              </span>
              <input
                type="file"
                accept=".png,.jpg,.jpeg,.pdf"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>
            {uploadedFile && (
              <div className="flex items-center justify-between text-xs bg-zinc-50 border border-zinc-200 px-3 py-2">
                <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium">
                  <FileText className="w-3.5 h-3.5" />
                  Uploaded: {uploadedFile.fileName} ({Math.round(uploadedFile.sizeBytes / 1024)} KB)
                </span>
                <a
                  href={uploadedFile.url}
                  target="_blank"
                  rel="noreferrer"
                  className="underline text-zinc-700 hover:text-zinc-950"
                >
                  Preview
                </a>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-semibold uppercase tracking-wide text-zinc-700">
              5. Print Position
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {PRINT_POSITIONS.map((pos) => {
                const active = positions.includes(pos);
                return (
                  <button
                    key={pos}
                    type="button"
                    onClick={() => togglePosition(pos)}
                    className={`py-2 px-3 text-xs font-semibold border transition-colors ${
                      active
                        ? 'bg-zinc-950 text-white border-zinc-950'
                        : 'bg-white text-zinc-800 border-zinc-300 hover:border-zinc-950'
                    }`}
                  >
                    {pos}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-semibold uppercase tracking-wide text-zinc-700">
                6. Special Instructions
              </label>
              {config.adminE2eePubKeyJwk && e2eeKeyRecord && (
                <label className="inline-flex items-center gap-1.5 text-xs text-zinc-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={encryptBrief}
                    onChange={(e) => setEncryptBrief(e.target.checked)}
                    className="accent-zinc-950"
                  />
                  <Lock className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Keep Note Private</span>
                </label>
              )}
            </div>
            <textarea
              rows={3}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder="Dimensions, Pantone/color notes, neck label customization, target event date..."
              className="w-full px-3 py-2 text-sm border border-zinc-300"
            />
          </div>

          <div className="space-y-3 border-t border-zinc-200 pt-5">
            <label className="block text-xs font-semibold uppercase tracking-wide text-zinc-700">
              7. Contact &amp; Delivery Details
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                required
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Full Name"
                className="px-3 py-2 text-sm border border-zinc-300"
              />
              <input
                type="tel"
                required
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="Phone (+977 98...)"
                className="px-3 py-2 text-sm border border-zinc-300"
              />
              <input
                type="email"
                required
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                placeholder="Email"
                className="px-3 py-2 text-sm border border-zinc-300"
              />
            </div>
            <input
              type="text"
              required
              value={deliveryAddress}
              onChange={(e) => setDeliveryAddress(e.target.value)}
              placeholder="Delivery Address (Province, District, Municipality, Ward, Street)"
              className="w-full px-3 py-2 text-sm border border-zinc-300"
            />
          </div>

          {error && <p className="text-xs font-medium text-red-600">{error}</p>}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
            <span className="inline-flex items-center gap-1.5 text-xs text-zinc-500">
              <ShieldCheck className="w-4 h-4 text-zinc-700" />
              We send your exact price first — pay only if you agree
            </span>
            <button
              type="submit"
              disabled={submitting || uploading}
              className="px-6 py-3 bg-zinc-950 text-white text-sm font-semibold hover:bg-zinc-800 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {isSignedIn ? (submitting ? 'Sending...' : 'Ask for Price Quote') : 'Sign In to Send Design'}
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}
