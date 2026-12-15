// A macro tracking shot. Coordinates live on the painted panel, in lens-height units.
// Change paint() for the finish, rain() for the layout, and render() for the move.
#include <algorithm>
#include <cmath>
#include <filesystem>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <random>
#include <sstream>
#include <stdexcept>
#include <string>
#include <vector>

struct Color {
    float r, g, b;
    Color operator+(Color c) const { return {r+c.r, g+c.g, b+c.b}; }
    Color operator*(float k) const { return {r*k, g*k, b*k}; }
};

float square(float x) { return x*x; }
float gauss(float x) { return std::exp(-x*x); }
float smooth(float x) {
    x = std::clamp(x, 0.f, 1.f);
    return x*x*(3-2*x);
}

Color paint(float x, float y, float light) {
    const float curve = y + .37f*x - .16f*x*x;
    const float key = curve + .43f - .4f*light;
    const float gleam = gauss((x - light + .45f*y)*2);
    Color coat = Color{.003f, .017f, .043f} * (.5f + gleam);
    coat = coat + Color{.025f, .20f, .36f} * gauss(6*key);
    coat = coat + Color{.44f, .83f, 1.f} * (gauss(26*key)*(.1f + gleam));
    const float stripe = curve - .129f;
    const float inlay = smooth((.024f - std::abs(stripe)) * 500)
                      + smooth((.005f - std::abs(stripe - .044f)) * 500);
    const Color gold = Color{1.f, .44f, .105f} * (.34f + 1.7f*gleam);
    return coat*(1-inlay) + gold*inlay + Color{.03f,.09f,.12f}*gauss((curve-.27f)*11);
}

struct Drop { float x, y, radius, tilt; };

std::vector<Drop> rain(float extentX, float extentY) {
    std::vector<Drop> drops = {{-.11f, .085f, .132f, .085f}, {.28f, -.14f, .073f, -.13f}};
    std::mt19937 rng(817);
    auto random = [&] { return float(rng()) / float(rng.max()); };
    // Large beads reserve space first. A fixed layout keeps sample frames reproducible.
    for (float radius : {.065f, .028f, .012f, .005f}) {
        const int attempts = int(16*extentX*extentY/radius);
        for (int i=0; i<attempts; ++i) {
            Drop next{extentX*(2*random()-1), extentY*(2*random()-1),
                      radius*(.37f+.63f*random()), .33f*random()-.165f};
            auto overlaps = [&](const Drop& d) {
                return square(next.x-d.x) + square(next.y-d.y) < square(next.radius+d.radius);
            };
            if (std::none_of(drops.begin(), drops.end(), overlaps)) drops.push_back(next);
        }
    }
    return drops;
}

// Approximate a spherical cap over the paint. Its rim reflects a strip light,
// while the lower edge concentrates light through the water onto the paint.
Color bead(const Drop& d, float u, float v, float light) {
    const float rr = u*u + v*v;
    const float z = std::sqrt(std::max(0.f, 1-rr));
    const float bend = .55f + .97f*z;
    Color c = paint(d.x + d.radius*u*bend, d.y + d.radius*v*bend, light);
    c = c * (.14f + .77f*smooth(v+.51f));
    const float rim = gauss(22*(rr-.93f));
    const float streak = v+.56f - .23f*u - .39f*u*u;
    const float box = smooth((.069f-std::abs(streak))*40) * smooth((.45f-std::abs(u+.22f-.29f*light))*21);
    const float glint = gauss((u+.41f-.25f*light)*11)*gauss(streak*13);
    const float caustic = gauss(6*(rr-.57f))*smooth(3*(v-.24f))*gauss((u-.24f)*2.6f);
    return c + Color{.39f,.76f,1.f} * (rim*(.16f+.25f*v*v) + caustic*.93f + .26f*gauss(6*streak))
             + Color{.94f,.99f,1.f} * (box*1.63f + glint*6);
}

unsigned char display(float x) {
    return static_cast<unsigned char>(255*std::sqrt(x/(1+x))+.5f);
}

void render(int width, int height, float t, const std::vector<Drop>& drops, std::ostream& out) {
    const float move = smooth(t);
    const float scale = std::min(width,height)*(1.52f-.67f*move);
    const float cx = width*.5f + (.052f-.23f*move)*scale;
    const float cy = height*.5f + (-.061f+.112f*move)*scale;
    const float light = 1.23f*t-.62f;
    std::vector<Color> plate(size_t(width)*height);
    for (int j=0; j<height; ++j) {
        for (int i=0; i<width; ++i) {
            plate[j*width+i] = paint((i-cx)/scale, (j-cy)/scale, light);
        }
    }

    for (const auto& d : drops) {
        const float x = cx+d.x*scale, y = cy+d.y*scale, r = d.radius*scale;
        const float reach = 1.45f*r+1;
        for (int j=std::max(0,int(y-reach)); j<height && j<y+reach; ++j) {
            for (int i=std::max(0,int(x-reach)); i<width && i<x+reach; ++i) {
                const float v = (j-y)/(.79f*r);
                const float u = (i-x)/r + d.tilt*v + .033f*std::sin(v*5+d.x*25);
                const float distance = std::sqrt(u*u+v*v);
                Color& base = plate[j*width+i];
                const float shadow = gauss((distance-1.03f)*8)*smooth(.63f+.52f*v);
                base = base*(1-.79f*shadow);
                const float coverage = smooth(.5f + r*(1-distance));
                if (coverage>0) base = base*(1-coverage) + bead(d,u,v,light)*coverage;
            }
        }
    }

    // Rack focus from one bead to the next. Feather the aperture for smooth motion.
    struct Tap { int dx, dy; float distance; };
    static const auto aperture = [] {
        std::vector<Tap> taps;
        for (int y=-12; y<=12; ++y) {
            for (int x=-12; x<=12; ++x) {
                taps.push_back({x,y,std::sqrt(float(x*x+y*y))});
            }
        }
        std::sort(taps.begin(), taps.end(), [](Tap a, Tap b) { return a.distance < b.distance; });
        return taps;
    }();
    const float focus = .068f-.166f*smooth((t-.31f)/.45f);
    std::vector<unsigned char> row(size_t(width)*3);
    for (int j=0; j<height; ++j) {
        for (int i=0; i<width; ++i) {
            const float depth = (j-cy+.15f*(i-cx))/scale;
            const float blur = std::min(12.f, .65f+scale*.046f*std::max(0.f,std::abs(depth-focus)-.03f));
            Color sum{};
            float weight = 0;
            for (const auto& tap : aperture) {
                if (tap.distance >= blur+.5f) break;
                const float w = std::min(1.f,blur+.5f-tap.distance);
                const int x = std::clamp(i+tap.dx,0,width-1);
                const int y = std::clamp(j+tap.dy,0,height-1);
                sum = sum + plate[y*width+x]*w;
                weight += w;
            }
            const float vignette = 1-.83f*(square(float(i)/width-.5f)+square(float(j)/height-.5f));
            const Color c = sum*(vignette/weight);
            row[i*3] = display(c.r);
            row[i*3+1] = display(c.g);
            row[i*3+2] = display(c.b);
        }
        out.write(reinterpret_cast<const char*>(row.data()), row.size());
    }
}

int main(int argc, char** argv) try {
    if (argc != 8) throw std::invalid_argument("scene WIDTH HEIGHT FPS TOTAL_FRAMES FIRST LAST OUTPUT_DIR");
    const int width = std::stoi(argv[1]), height = std::stoi(argv[2]);
    const int fps = std::stoi(argv[3]), frames = std::stoi(argv[4]);
    const int first = std::stoi(argv[5]), last = std::stoi(argv[6]);
    if (width<1 || height<1 || fps<1 || first<0 || first>last || last>=frames)
        throw std::invalid_argument("Invalid dimensions, frame rate or frame range");
    const std::filesystem::path dir(argv[7]);
    std::filesystem::create_directories(dir);
    const float side = std::min(width,height);
    const auto drops = rain(.4f+.6f*width/side, .24f+.6f*height/side);
    for (int frame=first; frame<=last; ++frame) {
        std::ostringstream name;
        name << std::setfill('0') << std::setw(6) << frame << ".ppm";
        std::ofstream out;
        out.exceptions(std::ios::failbit | std::ios::badbit);
        out.open(dir/name.str(),std::ios::binary);
        out << "P6\n" << width << ' ' << height << "\n255\n";
        render(width,height,float(frame)/std::max(1,frames-1),drops,out);
        out.close();
    }
    return 0;
} catch (const std::exception& error) {
    std::cerr << error.what() << '\n';
    return 1;
}
