import React, { useState } from "react";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";

const REGION = process.env.REACT_APP_AWS_REGION;
const RAW_BUCKET = process.env.REACT_APP_RAW_BUCKET;
const SUMMARY_BUCKET = process.env.REACT_APP_SUMMARY_BUCKET;

const s3 = new S3Client({
  region: REGION,
  credentials: {
    accessKeyId: process.env.REACT_APP_AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.REACT_APP_AWS_SECRET_ACCESS_KEY,
  },
});

export default function Upload() {
  const [file, setFile] = useState(null);
  const [status, setStatus] = useState("");
  const [summaries, setSummaries] = useState([]);
  const [userPrompt, setUserPrompt] = useState("");

  const handleUpload = async () => {
    if (!file) return;

    try {
      setStatus("⏳ Uploading...");
      setSummaries([]); // reset summaries for each new upload

      const arrayBuffer = await file.arrayBuffer();

      const uploadKey = `${Date.now()}-${file.name}`;  // <-- unique key every upload

      const uploadParams = {
        Bucket: RAW_BUCKET,
        Key: uploadKey,
        Body: arrayBuffer,
        ContentType: file.type,
        Metadata: {
          prompt: userPrompt || "",
        },
      };
     
      await s3.send(new PutObjectCommand(uploadParams));
      setStatus("✅ Upload successful! Generating summaries...");

      // Poll for both summaries
      const baseName = uploadKey.replace(/\.[^/.]+$/, "");
      const summaryKeys = [
        `${baseName}-summary1.txt`,
        `${baseName}-summary2.txt`,
      ];


      const fetchedSummaries = [];
      for (const key of summaryKeys) {
        const url = `https://${SUMMARY_BUCKET}.s3.${REGION}.amazonaws.com/${key}`;
        for (let i = 0; i < 15; i++) {
          try {
            const resp = await fetch(url);
            if (resp.ok) {
              const text = await resp.text();
              fetchedSummaries.push({ key, summary: text });
              break;
            }
          } catch {}
          await new Promise((res) => setTimeout(res, 2000));
        }
      }

      if (fetchedSummaries.length) {
        setSummaries(fetchedSummaries);
        setStatus("🎉 Summaries ready!");
      } else {
        setStatus("⚠️ Summaries not available yet, try refreshing later.");
      }
    } catch (err) {
      console.error(err);
      setStatus("❌ Upload failed");
    }
  };

  return (
    <div style={{ display: "flex", justifyContent: "center", alignItems: "center", height: "100vh" }}>
      <div style={{ textAlign: "center", width: "700px" }}>
        <h1>📄 Document Summarizer</h1>

        <input
          type="file"
          onChange={(e) => setFile(e.target.files[0])}
          style={{ display: "block", margin: "20px auto" }}
        />

        <textarea
          placeholder="Optional: type your prompt for the LLM"
          value={userPrompt}
          onChange={(e) => setUserPrompt(e.target.value)}
          style={{ width: "100%", minHeight: "80px", marginBottom: "10px" }}
        />

        <button onClick={handleUpload} disabled={!file} style={{ width: "100%", padding: "10px" }}>
          Upload & Summarize
        </button>

        <p>{status}</p>

        {summaries.length > 0 && (
          <div style={{ display: "flex", gap: "20px" }}>
            {summaries.map((s, idx) => (
              <div key={idx} style={{ flex: 1, background: "#f0f0f0", padding: "10px", maxHeight: "300px", overflowY: "auto" }}>
                <h3>{s.key.includes("1") ? "Claude 3" : "Meta Llama 4"}</h3>
                <pre style={{
                  textAlign: "left",
                  background: "#f0f0f0",
                  padding: "10px",
                  height: "250px",             // fixed height
                  overflowY: "auto",           // vertical scroll only
                  overflowX: "hidden",         // hide horizontal scroll
                  whiteSpace: "pre-wrap",      // wrap long lines
                  wordWrap: "break-word",      // force wrap if needed
                }}>
                  {s.summary}
                </pre>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
