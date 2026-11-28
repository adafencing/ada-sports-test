# ADA Sports - Landing Page

![ADA Sports](https://img.shields.io/badge/ADA%20Sports-Live-success)
![License](https://img.shields.io/badge/license-Proprietary-red)
![Netlify](https://img.shields.io/badge/Deployed%20on-Netlify-00C7B7)

Professional landing page for ADA Sports - a practical periodization and monitoring tool for coaches, clubs, and sport organizations.

## 🎯 Overview

ADA Sports provides structured training planning, clear weekly reviews, and better training decisions through integrated performance systems that connect planning, monitoring, and daily coaching decisions.

**Live Site:** [https://adasports.tech](https://adasports.tech) *(update with your domain)*

## ✨ Features

- **Responsive Design** - Optimized for desktop, tablet, and mobile devices
- **Dark Theme** - Professional dark purple background with dusty pink accents
- **Six Building Blocks** - Comprehensive workflow sections
- **Secure Contact Form** - Anti-spam protection with Netlify Forms
- **Legal Pages** - Privacy Policy and Terms & Conditions
- **External Links** - Direct access to app login and Dr Marko's blog
- **Mobile Menu** - Hamburger navigation for smaller screens
- **Smooth Scrolling** - Enhanced user experience with smooth navigation

## 📁 Project Structure

```
ada-sports-landing/
├── index.html                  # Main landing page
├── privacy-policy.html         # Privacy Policy page
├── terms.html                  # Terms and Conditions page
├── ada-sports-logo.svg         # ADA Sports logo (SVG)
├── ada-sports-logo-white.svg   # White version of logo
├── README.md                   # This file
└── .gitignore                  # Git ignore file
```

## 🚀 Quick Start

### Prerequisites

- Git installed on your machine
- A GitHub account
- A Netlify account (free tier works)
- Domain access (optional, for custom domain)

### Local Setup

1. **Clone the repository:**
   ```bash
   git clone https://github.com/YOUR_USERNAME/ada-sports-landing.git
   cd ada-sports-landing
   ```

2. **Open in browser:**
   ```bash
   # Simply open index.html in your browser
   open index.html  # macOS
   start index.html # Windows
   ```

   Or use a local server:
   ```bash
   # Python 3
   python -m http.server 8000
   
   # Node.js (with http-server)
   npx http-server -p 8000
   ```

3. **View locally:**
   Navigate to `http://localhost:8000`

## 🌐 Deployment to Netlify

### Method 1: Drag & Drop (Easiest)

1. Go to [Netlify](https://app.netlify.com)
2. Sign up or log in
3. Click **"Add new site"** → **"Deploy manually"**
4. Drag your project folder into the upload area
5. Wait ~30 seconds for deployment
6. Your site is live! 🎉

### Method 2: GitHub Integration (Recommended)

1. **Push to GitHub:**
   ```bash
   git add .
   git commit -m "Initial commit"
   git branch -M main
   git remote add origin https://github.com/YOUR_USERNAME/ada-sports-landing.git
   git push -u origin main
   ```

2. **Connect to Netlify:**
   - Go to [Netlify](https://app.netlify.com)
   - Click **"Add new site"** → **"Import from Git"**
   - Select **GitHub** and authorize
   - Choose your repository
   - Configure build settings:
     - **Build command:** *(leave empty)*
     - **Publish directory:** `/` or `.`
   - Click **"Deploy site"**

3. **Your site is live!**
   - Netlify provides a URL: `https://random-name-123.netlify.app`
   - You can customize this or add your own domain

## 🔗 Custom Domain Setup

### Step 1: Add Domain in Netlify

1. Go to **Site settings** → **Domain management**
2. Click **"Add custom domain"**
3. Enter your domain: `adasports.tech`
4. Click **"Verify"**

### Step 2: Configure DNS

Add these DNS records at your domain registrar (GoDaddy, Namecheap, etc.):

**For Root Domain (adasports.tech):**

| Type  | Name | Value                          | TTL  |
|-------|------|--------------------------------|------|
| A     | @    | 75.2.60.5                      | 3600 |
| CNAME | www  | your-site-name.netlify.app     | 3600 |

**For Subdomain (www.adasports.tech):**

| Type  | Name | Value                          | TTL  |
|-------|------|--------------------------------|------|
| CNAME | www  | your-site-name.netlify.app     | 3600 |

### Step 3: Enable HTTPS

1. In Netlify → **Domain settings**
2. Scroll to **HTTPS**
3. Click **"Verify DNS configuration"**
4. Click **"Provision certificate"**
5. Wait for SSL certificate (usually 1-4 hours)

**Note:** DNS propagation can take 24-48 hours, but typically completes in 1-4 hours.

Check DNS propagation: [https://dnschecker.org](https://dnschecker.org)

## 📧 Contact Form Configuration

The landing page includes a secure contact form with anti-spam protection.

### Enable Email Notifications

1. Go to **Netlify Dashboard** → Your Site → **Forms**
2. Click on your form name (`contact`)
3. Click **"Form notifications"**
4. Add **Email notification**
5. Enter email: `adaoffice@adasports.tech`
6. Select: "Send notification for all form submissions"
7. Save

### Form Features

- ✅ **Netlify Forms** - Built-in spam filtering
- ✅ **Honeypot Field** - Catches automated bots
- ✅ **Email Validation** - Ensures valid email format
- ✅ **Submissions Storage** - All submissions saved in Netlify dashboard

### Test Form Submission

1. Deploy your site
2. Visit the contact form
3. Submit a test email
4. Check your email inbox (`adaoffice@adasports.tech`)
5. Verify submission in **Netlify Dashboard** → **Forms**

## 🎨 Customization

### Update Colors

Edit color variables in the CSS (around line 10):

```css
:root {
    --primary-dark: #232033;
    --primary-navy: #2d2740;
    --accent-cyan: #C9637A;      /* Main accent color */
    --accent-electric: #D997A8;  /* Secondary accent */
    --text-light: #e8edf5;
    --text-muted: #b8b0c8;
    --surface-dark: #1a1625;
}
```

### Update Content

- **Hero Section:** Lines 720-735
- **Features (Six Building Blocks):** Lines 740-785
- **Benefits Section:** Lines 790-825
- **CTA Section:** Lines 830-850
- **Footer:** Lines 855-875

### Update Links

- **Login Button:** Line 714 - `https://web.adasports.tech`
- **Dr Marko Blog:** Line 712 - `https://drmarko.blog`
- **Contact Email:** Multiple locations - `adaoffice@adasports.tech`

### Change Logo

Replace `ada-sports-logo.svg` with your own logo:
1. Ensure logo is optimized for web
2. Recommended size: 60px height (auto width)
3. Update logo reference in navigation (around line 708)

## 🔧 Technical Stack

- **HTML5** - Semantic markup
- **CSS3** - Custom styling with CSS variables
- **JavaScript (Vanilla)** - No frameworks or dependencies
- **Epilogue Font** - Google Fonts
- **Netlify Forms** - Contact form handling
- **SVG** - Scalable vector graphics for logo

## 📱 Browser Support

- ✅ Chrome (latest)
- ✅ Firefox (latest)
- ✅ Safari (latest)
- ✅ Edge (latest)
- ✅ Mobile browsers (iOS Safari, Chrome Mobile)

## 🐛 Troubleshooting

### Form Not Sending Emails

1. Check form has `name` attribute
2. Verify `data-netlify="true"` is present
3. Ensure hidden field `form-name` matches form name
4. Check email notifications are configured in Netlify
5. Look for submissions in Netlify Forms dashboard

### Custom Domain Not Working

1. Verify DNS records are correct
2. Check DNS propagation: [dnschecker.org](https://dnschecker.org)
3. Wait 24-48 hours for full propagation
4. Clear browser cache
5. Try incognito/private browsing mode

### Mobile Menu Not Working

1. Check JavaScript is enabled
2. Verify all script tags are present
3. Check browser console for errors
4. Test on different devices/browsers

### Logo Not Displaying

1. Verify logo file path is correct
2. Check logo file exists in root directory
3. Ensure logo file name matches reference
4. Test with absolute path: `/ada-sports-logo.svg`

## 📄 License

© 2026 Digital Sport Solutions Pte Ltd. All rights reserved.

This is proprietary software. Unauthorized copying, distribution, or use is prohibited.

## 📞 Contact & Support

**Company:** Digital Sport Solutions Pte Ltd  
**Address:** 160 Robinson Road, #14-04, Singapore 068914  
**Email:** [adaoffice@adasports.tech](mailto:adaoffice@adasports.tech)  
**Website:** [https://adasports.tech](https://adasports.tech)  
**Blog:** [https://drmarko.blog](https://drmarko.blog)

## 🚦 Deployment Checklist

Before going live, ensure:

- [ ] All content is proofread and accurate
- [ ] Contact form is tested and working
- [ ] Email notifications are configured
- [ ] Privacy Policy is reviewed
- [ ] Terms & Conditions are reviewed
- [ ] All links are working (internal and external)
- [ ] Logo displays correctly
- [ ] Custom domain is connected
- [ ] HTTPS/SSL is enabled
- [ ] Mobile responsiveness is tested
- [ ] Cross-browser testing completed
- [ ] Google Analytics added (optional)
- [ ] Favicon added (optional)

## 📝 Changelog

### Version 1.0.0 (January 2026)
- Initial release
- Landing page with six building blocks
- Secure contact form with anti-spam
- Privacy Policy and Terms pages
- Mobile responsive design
- Dark theme with dusty pink accents

## 🙏 Credits

**Design & Development:** Digital Sport Solutions Team  
**Fonts:** Epilogue by Google Fonts  
**Hosting:** Netlify  
**Version Control:** GitHub

---

**Built with ❤️ for coaches, clubs, and sport organizations**

For updates and support, visit our [GitHub repository](https://github.com/YOUR_USERNAME/ada-sports-landing) or contact us at [adaoffice@adasports.tech](mailto:adaoffice@adasports.tech).