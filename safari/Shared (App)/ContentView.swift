import SwiftUI

struct ContentView: View {
    var body: some View {
        VStack(spacing: 24) {
            Image(systemName: "arrow.down.circle.fill")
                .resizable()
                .scaledToFit()
                .frame(width: 80, height: 80)
                .foregroundColor(.cyan)

            Text("Internet Video Download Assistant")
                .font(.title2)
                .fontWeight(.bold)
                .multilineTextAlignment(.center)

            Text("IDM Tarzı Hızlı ve Güvenli Video İndirici")
                .font(.subheadline)
                .foregroundColor(.secondary)

            Divider()
                .padding(.horizontal)

            VStack(alignment: .leading, spacing: 14) {
                Text("Safari'de Nasıl Etkinleştirilir?")
                    .font(.headline)
                    .padding(.bottom, 4)

                HStack(alignment: .top, spacing: 12) {
                    Text("1")
                        .font(.caption)
                        .fontWeight(.bold)
                        .frame(width: 24, height: 24)
                        .background(Color.cyan)
                        .foregroundColor(.white)
                        .clipShape(Circle())
                    Text("Cihazınızda **Ayarlar > Safari > Uzantılar** (veya Mac Safari Tercihler > Uzantılar) menüsüne gidin.")
                        .font(.subheadline)
                }

                HStack(alignment: .top, spacing: 12) {
                    Text("2")
                        .font(.caption)
                        .fontWeight(.bold)
                        .frame(width: 24, height: 24)
                        .background(Color.cyan)
                        .foregroundColor(.white)
                        .clipShape(Circle())
                    Text("**Video Download Assistant** eklentisini açın ve izinleri onaylayın.")
                        .font(.subheadline)
                }

                HStack(alignment: .top, spacing: 12) {
                    Text("3")
                        .font(.caption)
                        .fontWeight(.bold)
                        .frame(width: 24, height: 24)
                        .background(Color.cyan)
                        .foregroundColor(.white)
                        .clipShape(Circle())
                    Text("Safari'yi açın, herhangi bir video sayfasına gidin ve araç çubuğundaki eklenti simgesine dokunun.")
                        .font(.subheadline)
                }
            }
            .padding()
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color.secondary.opacity(0.12))
            .cornerRadius(14)

            Spacer()
        }
        .padding(24)
        .frame(minWidth: 340, minHeight: 460)
    }
}

#Preview {
    ContentView()
}
