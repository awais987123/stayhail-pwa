# Demo photos

These 18 images are openly licensed stand-ins used **only** where a host has not uploaded
their own photos yet, and in demo mode. They are not photos of any StayHail property.

Both apps label every one of them with a visible **"Demo photo"** tag, so a traveller never
mistakes them for the real place. As soon as the API returns a real photo URL, the real
photo is shown and the tag disappears.

Sources (all free to use):

- **alpine-lodge** sample site: photos from Pexels, under the Pexels licence (free for commercial use, no attribution required).
- **mouseartdesign/myHotelTemplate** (MIT licence): images from Unsplash, under the Unsplash licence.
- **Next.js examples** (`mountains.jpg`): from Unsplash, under the Unsplash licence.

Files were resized and converted to WebP. Copies live in `mobile/assets/demo/` and `admin/public/demo/`.

To stop using them, delete the files and the lists that point at them: the `DEMO` map in
`mobile/src/ui/Photo.tsx` and the `DEMO` list in `admin/src/components/ui.tsx`.
